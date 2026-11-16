// TS コーデックが Python（photonrelay）とバイト一致するかの検証（ゴールデン）。
// fixtures/vectors.json は `python client/tool/gen_vectors.py` で生成する。
// 固定ベクタに対して全フィールドを厳密検証することで、ミューテーションを高確率で殺す。

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Encoder, Decoder } from "../src/codec/fountain";
import * as frame from "../src/codec/frame";
import { wrap, unwrap } from "../src/envelope";

const here = dirname(fileURLToPath(import.meta.url));
const v = JSON.parse(readFileSync(join(here, "..", "..", "fixtures", "vectors.json"), "utf8"));

function hexToBytes(h: string): Uint8Array
{
  const a = new Uint8Array(h.length / 2);
  for(let i = 0; i < a.length; i++)
  {
    a[i] = parseInt(h.substr(i * 2, 2), 16);
  }
  return a;
}

function bytesToHex(b: Uint8Array): string
{
  let s = "";
  for(let i = 0; i < b.length; i++)
  {
    s += b[i].toString(16).padStart(2, "0");
  }
  return s;
}

describe("parity (JS↔Python)", () =>
{
  for(const c of v.cases)
  {
    const data = hexToBytes(c.dataHex);

    it(`fountain encode が Python とバイト一致 (K=${c.k})`, () =>
    {
      const enc = new Encoder(data, c.blockSize);
      expect(enc.k).toBe(c.k);
      expect(enc.totalLen).toBe(c.totalLen);
      for(const row of c.fountain)
      {
        expect(bytesToHex(enc.symbol(row.seed))).toBe(row.symbolHex);
      }
    });

    it(`Python生成symbolをTSが復号 (K=${c.k})`, () =>
    {
      const dec = new Decoder(c.k, c.totalLen);
      for(const row of c.fountain)
      {
        dec.addSymbol(row.seed, hexToBytes(row.symbolHex));
        if(dec.isDone())
        {
          break;
        }
      }
      expect(dec.isDone()).toBe(true);
      expect(bytesToHex(dec.result())).toBe(c.dataHex);
    });
  }

  it("frame が全フィールドでバイト一致", () =>
  {
    for(const f of v.frames)
    {
      const wire = frame.encode({
        type: f.type,
        session_id: f.session_id,
        seed: f.seed,
        k: f.k,
        total_len: f.total_len,
        payload: hexToBytes(f.payloadHex),
      });
      expect(bytesToHex(wire)).toBe(f.wireHex);
      const d = frame.decode(hexToBytes(f.wireHex));
      expect(d.type).toBe(f.type);
      expect(d.session_id).toBe(f.session_id);
      expect(d.seed).toBe(f.seed);
      expect(d.k).toBe(f.k);
      expect(d.total_len).toBe(f.total_len);
      expect(bytesToHex(d.payload)).toBe(f.payloadHex);
    }
  });

  it("封筒が Python とバイト一致し、往復で名前とデータが戻る", () =>
  {
    for(const e of v.envelopes)
    {
      const data = hexToBytes(e.dataHex);
      expect(bytesToHex(wrap(e.name, data))).toBe(e.wrappedHex);
      const got = unwrap(hexToBytes(e.wrappedHex));
      expect(got.name).toBe(e.name);
      expect(bytesToHex(got.data)).toBe(e.dataHex);
    }
  });
});
