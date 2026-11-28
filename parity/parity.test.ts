// TS コーデックが Python（photonrelay）とバイト一致するかの検証（ゴールデン）。
// vectors.json は parity/gen_vectors.py（npm run gen:vectors）で作る。
// 固定ベクタに対して全フィールドを厳密検証することで、
// ミューテーションを高確率で殺す。

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as url from "node:url";
import * as path from "node:path";
import {
  LtEncoder,
  LtDecoder,
  countToComplete,
} from "photon-core/envelope/LubyTransform";
import * as Letter from "photon-core/envelope/Letter";
import { DataFormat } from "photon-core/DataFormat";
import { EnvelopeFormat } from "photon-core/EnvelopeFormat";
import type { MergeResult } from "photon-core/EnvelopeFormat";
import type { FrameProgress } from "photon-core/envelope/FrameEnvelopeFormat";
import {
  MAX_BLOCK_COUNT,
  MAX_BODY_LENGTH,
  MAX_SEND_LENGTH,
} from "photon-core/envelope/FrameEnvelopeFormat";
import { crc32 } from "photon-core/util/crc32";
import * as HexUtil from "photonrelay-parity/HexUtil";

// vectors.json の形。
interface Vectors
{
  readonly cases: readonly FountainCase[];
  readonly frames: readonly FrameVector[];
  readonly envelopes: readonly EnvelopeVector[];
  readonly dataTypes: readonly DataTypeVector[];
  readonly opticalSend: OpticalSendVector;
  // Python の送信（optical）が送れる大きさの上限（バイト）。
  readonly maxSendLength: number;
  // Python の受信（receiver）が受け取る本体の大きさ（バイト）と block の数（k）の上限。
  readonly maxBodyLength: number;
  readonly maxBlockCount: number;
  // CDF の境界の両側の u32 を引く seed の symbol（合計の丸めの違いを見る）。
  readonly cdfEdges: readonly FountainCase[];
  // Python の送信と受信が出す、要る枚数の目安。
  readonly completeCounts: readonly CompleteCountVector[];
}

// 要る枚数の目安の1件。
interface CompleteCountVector
{
  readonly k: number;
  readonly count: number;
}

// fountain の符号化の1件。
interface FountainCase
{
  readonly blockSize: number;
  readonly dataHex: string;
  readonly k: number;
  readonly totalLen: number;
  readonly fountain: readonly FountainSymbol[];
}

// fountain の symbol の1つ。
interface FountainSymbol
{
  readonly seed: number;
  readonly symbolHex: string;
}

// Letter の1件（名前は Python の側に合わせている）。
interface FrameVector
{
  readonly data_type: number;
  readonly session_id: number;
  readonly seed: number;
  readonly k: number;
  readonly total_len: number;
  readonly payloadHex: string;
  readonly wireHex: string;
}

// ファイルの形式の1件。
interface EnvelopeVector
{
  readonly name: string;
  readonly dataHex: string;
  readonly wrappedHex: string;
}

// 種類の名前と、そこから作る data_type の1件。
interface DataTypeVector
{
  readonly name: string;
  readonly dataType: number;
}

// Python の送信（optical）が QR に入れる文字（base45）と、送ったファイル。
interface OpticalSendVector
{
  readonly name: string;
  readonly dataHex: string;
  readonly texts: readonly string[];
}

const here = path.dirname(url.fileURLToPath(import.meta.url));
const vectorsPath = path.join(here, "vectors.json");
const vectors: Vectors = JSON.parse(fs.readFileSync(vectorsPath, "utf8"));

describe("Python とバイト一致するか（JS↔Python）", () => {
  for(const fountainCase of vectors.cases)
  {
    const data = HexUtil.hexToBytes(fountainCase.dataHex);

    it(`fountain の符号化が Python とバイト一致する（K=${fountainCase.k}）`, () => {
      const encoder = new LtEncoder(data, fountainCase.blockSize);

      expect(encoder.k).toBe(fountainCase.k);
      expect(encoder.totalLen).toBe(fountainCase.totalLen);
      for(const row of fountainCase.fountain)
      {
        expect(HexUtil.bytesToHex(encoder.createSymbol(row.seed))).toBe(row.symbolHex);
      }
    });

    it(`Python が作った symbol を TS で復号できる（K=${fountainCase.k}）`, () => {
      const decoder = new LtDecoder(fountainCase.k, fountainCase.totalLen);

      for(const row of fountainCase.fountain)
      {
        decoder.addSymbol(row.seed, HexUtil.hexToBytes(row.symbolHex));
        if(decoder.isDone())
        {
          break;
        }
      }

      expect(decoder.isDone()).toBe(true);
      expect(HexUtil.bytesToHex(decoder.getResult())).toBe(fountainCase.dataHex);
    });
  }

  for(const edge of vectors.cdfEdges)
  {
    it(`CDF の境界に当たる seed の symbol が Python とバイト一致する（K=${edge.k}）`, () => {
      const data = HexUtil.hexToBytes(edge.dataHex);

      const encoder = new LtEncoder(data, edge.blockSize);

      expect(encoder.k).toBe(edge.k);
      for(const row of edge.fountain)
      {
        // 合計の丸めが Python と違うと、この seed の次数が変わり別の block の XOR になる
        expect(HexUtil.bytesToHex(encoder.createSymbol(row.seed))).toBe(row.symbolHex);
      }
    });
  }

  for(const row of vectors.completeCounts)
  {
    it(`要る枚数の目安が、Web の受信と Python で同じ（K=${row.k}）`, () => {
      const count = countToComplete(row.k);

      // 片方だけ変えると、同じ送信でも「目安 n枚」と Web の「約 n 枚」が食い違う
      expect(count).toBe(row.count);
    });
  }

  it("Letter の符号化が全フィールドでバイト一致", () => {
    for(const frame of vectors.frames)
    {
      const letter = {
        dataType: frame.data_type,
        sessionId: frame.session_id,
        seed: frame.seed,
        k: frame.k,
        totalLen: frame.total_len,
        payload: HexUtil.hexToBytes(frame.payloadHex),
      };

      const wire = Letter.encode(letter);

      expect(HexUtil.bytesToHex(wire)).toBe(frame.wireHex);
    }
  });

  it("Python が作った Letter を全フィールドで復号できる", () => {
    for(const frame of vectors.frames)
    {
      const wire = HexUtil.hexToBytes(frame.wireHex);

      const decoded = Letter.decode(wire);

      expect(decoded.dataType).toBe(frame.data_type);
      expect(decoded.sessionId).toBe(frame.session_id);
      expect(decoded.seed).toBe(frame.seed);
      expect(decoded.k).toBe(frame.k);
      expect(decoded.totalLen).toBe(frame.total_len);
      expect(HexUtil.bytesToHex(decoded.payload)).toBe(frame.payloadHex);
    }
  });

  it("種類の名前から作る data_type が Python と一致する", () => {
    for(const dataType of vectors.dataTypes)
    {
      const name = new TextEncoder().encode(dataType.name);

      expect(crc32(name)).toBe(dataType.dataType);
    }
  });

  it("ファイルの形式が Python とバイト一致する", () => {
    for(const envelope of vectors.envelopes)
    {
      const data = HexUtil.hexToBytes(envelope.dataHex);

      const wrapped = DataFormat.FILE.encode({ name: envelope.name, data });

      expect(HexUtil.bytesToHex(wrapped)).toBe(envelope.wrappedHex);
    }
  });

  it("Python が作ったファイルの形式から、名前とデータが戻る", () => {
    for(const envelope of vectors.envelopes)
    {
      const wrapped = HexUtil.hexToBytes(envelope.wrappedHex);

      const got = DataFormat.FILE.decode(wrapped);

      expect(got).not.toBeNull();
      expect(got!.name).toBe(envelope.name);
      expect(HexUtil.bytesToHex(got!.data)).toBe(envelope.dataHex);
    }
  });

  it("Python の送信が QR に入れる文字を、Web の受信（FRAME）で読める", () => {
    const merge = EnvelopeFormat.FRAME.createMerger([DataFormat.FILE.type]);
    let result: MergeResult<FrameProgress> = { type: "skip" };

    for(const text of vectors.opticalSend.texts)
    {
      result = merge(new TextEncoder().encode(text));
      // block の大きさが食い違うと、全部 skip になり finish に着かない
      expect(result.type).not.toBe("skip");
      if(result.type === "finish")
      {
        break;
      }
    }

    expect(result.type).toBe("finish");
    if(result.type !== "finish")
    {
      return;
    }
    expect(result.dataType).toBe(DataFormat.FILE.type);
    const got = DataFormat.FILE.decode(result.body);
    expect(got).not.toBeNull();
    expect(got!.name).toBe(vectors.opticalSend.name);
    expect(HexUtil.bytesToHex(got!.data)).toBe(vectors.opticalSend.dataHex);
  });

  it("送れる大きさの上限が、Web の送信と Python の送信で同じ", () => {
    // 片方だけ変えると、Python の送信は Web の受信が固まる（または読み捨てる）大きさを送れてしまう
    expect(typeof MAX_SEND_LENGTH).toBe("number");
    expect(vectors.maxSendLength).toBe(MAX_SEND_LENGTH);
  });

  it("受け取る大きさと k の上限が、Web の受信と Python の受信で同じ", () => {
    // 片方だけ変えると、片方だけが受け取る封書や、片方だけが巨大な配列を作らされる封書ができる
    expect(typeof MAX_BODY_LENGTH).toBe("number");
    expect(typeof MAX_BLOCK_COUNT).toBe("number");
    expect(vectors.maxBodyLength).toBe(MAX_BODY_LENGTH);
    expect(vectors.maxBlockCount).toBe(MAX_BLOCK_COUNT);
  });
});
