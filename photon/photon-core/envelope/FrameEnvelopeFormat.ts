import type { EnvelopeFormat, MergeResult, SplitResult } from "photon-core/EnvelopeFormat";
import { countToComplete, LtDecoder, LtEncoder } from "photon-core/envelope/LubyTransform";
import * as Letter from "photon-core/envelope/Letter";
import { crc32 } from "photon-core/util/Crc32";

// フレームの封筒。LT 符号（LubyTransform）で分割し、1枚ずつ Letter のヘッダーと CRC で包む。
// 1通に入れる本体の量（blockSize）は送る側の設定。封書には書かないが、payload の長さがそのまま blockSize なので、読む側は設定なしでどの blockSize も読める。
// completeCount は、K（block の数）だけから数える（LubyTransform の countToComplete）。
// 中身の種類は、名前の crc32（4バイト）にして封書ごとのヘッダーに書く。
// 途中の状態は、集まった割合（0〜1）。
export class FrameEnvelopeFormat implements EnvelopeFormat<number>
{
  // 1通の封書に入れる本体のバイト数。小さくすると2次元コードが疎になり、読みやすくなる。
  readonly blockSize: number;

  constructor(blockSize: number)
  {
    if(!Number.isInteger(blockSize) || blockSize < 1)
    {
      throw new Error(`blockSize は 1 以上の整数にする（${blockSize}）`);
    }
    this.blockSize = blockSize;
  }

  split(body: Uint8Array, dataType: string): SplitResult
  {
    if(body.length > MAX_BODY_LENGTH)
    {
      throw new Error(`本体が大きすぎる（${body.length} バイト。上限は ${MAX_BODY_LENGTH} バイト）`);
    }
    const k = Math.max(1, Math.ceil(body.length / this.blockSize));
    if(k > MAX_K)
    {
      throw new Error(`block が多すぎる（${k} 個。上限は ${MAX_K} 個。blockSize を大きくする）`);
    }
    const encoder = new LtEncoder(body, this.blockSize);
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
    };
  }

  createMerger(dataTypes: readonly string[]): ((part: Uint8Array) => MergeResult<number>)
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
    // 揃った送信。復号器は手放し、印だけ残す。
    const finished = new Set<string>();
    return (part) =>
    {
      const letter = tryDecode(part);
      if(letter === null || !isWellFormed(letter))
      {
        return { type: "skip" };
      }
      const dataType = known.get(letter.data_type);
      if(dataType === undefined)
      {
        return { type: "skip" };
      }
      const key = `${letter.data_type}:${letter.session_id}`;
      if(finished.has(key))
      {
        return { type: "skip" };
      }
      let session = sessions.get(key);
      if(session === undefined)
      {
        session = { decoder: new LtDecoder(letter.k, letter.total_len), blockSize: letter.payload.length, seeds: new Set() };
        sessions.set(key, session);
      }
      // 同じ seed の重複と、同じ送信なのに長さの食い違うものは読まない。
      if(session.seeds.has(letter.seed)
        || session.decoder.totalLen !== letter.total_len || session.blockSize !== letter.payload.length)
      {
        return { type: "skip" };
      }
      session.seeds.add(letter.seed);
      if(session.decoder.addSymbol(letter.seed, letter.payload))
      {
        sessions.delete(key);
        finished.add(key);
        return { type: "finish", dataType, body: session.decoder.result() };
      }
      return { type: "reading", dataType, progress: session.decoder.progress() };
    };
  }
}

// 封書の total_len（4バイト）で表せる長さまで。
const MAX_BODY_LENGTH = 0xffffffff;

// block の数の上限。読む側が、作られた封書のために大きすぎる復号器を作らないようにする。
// blockSize が 256 なら、本体の上限（4GiB−1）まで届く。
const MAX_K = 2 ** 24;

// 届いた封書を、同じ種類・同じ送信ごとにまとめて組み立てる。
interface Session
{
  readonly decoder: LtDecoder;
  readonly blockSize: number;
  readonly seeds: Set<number>;
}

// 正しい送信から出てくる形か。k は total_len と blockSize（payload の長さ）から決まり、上限を超えない。
// k が total_len と食い違う封書や、上限を超える k の封書を、ここで落とす。
function isWellFormed(letter: Letter.Letter): boolean
{
  const blockSize = letter.payload.length;
  return blockSize >= 1
    && letter.k <= MAX_K
    && letter.k === Math.max(1, Math.ceil(letter.total_len / blockSize));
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
