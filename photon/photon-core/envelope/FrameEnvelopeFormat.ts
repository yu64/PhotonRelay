import type { EnvelopeFormat, MergeResult, SplitResult } from "photon-core/EnvelopeFormat";
import { countToComplete, DEFAULT_BLOCK_SIZE, LtDecoder, LtEncoder } from "photon-core/envelope/LubyTransform";
import * as Letter from "photon-core/envelope/Letter";
import { crc32 } from "photon-core/util/Crc32";

// フレームの封筒。LT 符号（LubyTransform）で分割し、1枚ずつ Letter のヘッダーと CRC で包む。
// 1通に入れる本体の量は DEFAULT_BLOCK_SIZE に固める。
// completeCount は、K（block の数）だけから数える（LubyTransform の countToComplete）。
// 中身の種類は、名前の crc32（4バイト）にして封書ごとのヘッダーに書く。
// 途中の状態は、集まった割合（0〜1）。
export const FrameEnvelopeFormat: EnvelopeFormat<number> = {
  split(body, dataType)
  {
    if(body.length > MAX_BODY_LENGTH)
    {
      throw new Error(`本体が大きすぎる（${body.length} バイト。上限は ${MAX_BODY_LENGTH} バイト）`);
    }
    const encoder = new LtEncoder(body, DEFAULT_BLOCK_SIZE);
    const dataTypeHash = hashDataType(dataType);
    const sessionId = randomSessionId();
    const toLetter = (seed: number): Uint8Array => Letter.encode({
      data_type: dataTypeHash,
      session_id: sessionId,
      seed,
      k: encoder.k,
      total_len: encoder.totalLen,
      payload: encoder.symbol(seed),
    });
    return {
      parts: seeds().map(toLetter),
      completeCount: countToComplete(encoder.k),
    } satisfies SplitResult;
  },
  createMerger(dataTypes)
  {
    const known = new Map<number, string>();
    for(const dataType of dataTypes)
    {
      const hash = hashDataType(dataType);
      const other = known.get(hash);
      if(other !== undefined && other !== dataType)
      {
        throw new Error(`中身の種類 "${other}" と "${dataType}" は、封書の上で見分けられない（crc32 が同じ）`);
      }
      known.set(hash, dataType);
    }
    const sessions = new Map<string, Session>();
    return (part): MergeResult<number> =>
    {
      const letter = tryDecode(part);
      // k が 0 の封書は、正しい送信からは出てこない。
      if(letter === null || letter.k === 0)
      {
        return { type: "skip" };
      }
      const dataType = known.get(letter.data_type);
      if(dataType === undefined)
      {
        return { type: "skip" };
      }
      const key = `${letter.data_type}:${letter.session_id}`;
      let session = sessions.get(key);
      if(session === undefined)
      {
        session = { decoder: new LtDecoder(letter.k, letter.total_len), seeds: new Set(), isFinished: false };
        sessions.set(key, session);
      }
      // 揃った後に届いたもの、同じ seed の重複、ヘッダーの食い違うものは読まない。
      if(session.isFinished || session.seeds.has(letter.seed)
        || session.decoder.k !== letter.k || session.decoder.totalLen !== letter.total_len)
      {
        return { type: "skip" };
      }
      session.seeds.add(letter.seed);
      if(session.decoder.addSymbol(letter.seed, letter.payload))
      {
        session.isFinished = true;
        return { type: "finish", dataType, body: session.decoder.result() };
      }
      return { type: "reading", dataType, progress: session.decoder.progress() };
    };
  },
};

// 封書の total_len（4バイト）で表せる長さまで。
const MAX_BODY_LENGTH = 0xffffffff;

// 届いた封書を、同じ種類・同じ送信ごとにまとめて組み立てる。
interface Session
{
  readonly decoder: LtDecoder;
  readonly seeds: Set<number>;
  isFinished: boolean;
}

function hashDataType(dataType: string): number
{
  return crc32(new TextEncoder().encode(dataType));
}

function randomSessionId(): number
{
  return crypto.getRandomValues(new Uint16Array(1))[0];
}

// 0 から順に、終わりなく。
function* seeds(): Generator<number, never, undefined>
{
  for(let seed = 0; ; seed = (seed + 1) >>> 0)
  {
    yield seed;
  }
}

function tryDecode(part: Uint8Array): Letter.Letter | null
{
  try
  {
    return Letter.decode(part);
  }
  catch
  {
    return null;
  }
}
