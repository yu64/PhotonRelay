import type { EnvelopeFormat, MergeResult, SplitResult } from "photon";

// 番号付きの封筒の組み立ての途中。
export interface IndexedProgress
{
  // 読めた断片の数（同じ番号の重なりは数えない）。
  readonly readCount: number;
  // 全部の断片の数。全部読めば戻せる。
  readonly totalCount: number;
}

// 1つの断片に入れる base64 の文字数の既定。隔離PC の低い解像度のカメラでも読める密度にする。
export const DEFAULT_INDEXED_CHUNK_LENGTH = 250;

// 断片の数の上限。細工した1枚の断片で、巨大な入れ物を作らされないよう決めておく。
const MAX_TOTAL = 65536;

// 番号付きの封筒。stage-0 の読み方で決まる形なので、photon ではなくアプリに置く。
// 本体を base64 にして chunkLength 文字ずつに分け、
// 1枚ずつ <番号>|<全部の数>|<base64 の断片> の文字にする（番号は 0 から）。
// stage-0（client/iso/stage0.py）の読み方と同じ形。stage-0 は手で打つので、
// LT や base45 を使わず、標準ライブラリだけで戻せる形にしている（設計書 §8）。
// 全部の番号が揃えば戻せるので、completeCount は断片の数。送るときは番号の順に繰り返す。
// 種類の名前を書く場所が無いので、作るときに決めた1つの種類だけを運ぶ。
// 送信を見分ける印も無いので、全部の数が変わったら別の送信として集め直す。
// 揃ったあとも映り続ける同じ断片は読まない（揃えたものと違う断片が来たら、新しい送信として集める）。
export class IndexedEnvelopeFormat implements EnvelopeFormat<IndexedProgress>
{
  public readonly dataType: string;
  public readonly chunkLength: number;

  public constructor(dataType: string, chunkLength = DEFAULT_INDEXED_CHUNK_LENGTH)
  {
    if(!Number.isSafeInteger(chunkLength) || chunkLength <= 0)
    {
      throw new Error(`断片の文字数は 1 以上の整数にする（${chunkLength} が来た）`);
    }
    this.dataType = dataType;
    this.chunkLength = chunkLength;
  }

  public split(body: Uint8Array, dataType: string): SplitResult
  {
    if(dataType !== this.dataType)
    {
      throw new Error(`この封筒は ${this.dataType} だけを運ぶ（${dataType} が来た）`);
    }
    const text = toBase64(body);
    // 空の本体も、空の断片1つで送る（stage-0 は断片が1つも無いと終わらない）。
    const total = Math.max(1, Math.ceil(text.length / this.chunkLength));
    if(total > MAX_TOTAL)
    {
      throw new Error(`断片が多すぎる（${total} 個。上限は ${MAX_TOTAL} 個）`);
    }
    const parts: Uint8Array[] = [];
    for(let i = 0; i < total; i++)
    {
      const chunk = text.slice(i * this.chunkLength, (i + 1) * this.chunkLength);
      parts.push(new TextEncoder().encode(`${i}|${total}|${chunk}`));
    }
    return { parts: cycle(parts), completeCount: total };
  }

  public createMerger(
    dataTypes: readonly string[]
  ): (part: Uint8Array) => MergeResult<IndexedProgress>
  {
    const isWanted = dataTypes.includes(this.dataType);
    const dataType = this.dataType;
    // 集めている送信の、番号ごとの断片。
    let chunks = new Map<number, string>();
    let total: number | null = null;
    // 直前に揃えた送信の断片。映り続けるあいだ、同じものを読み直さない。
    let finished: Finished | null = null;
    return (part) => {
      const parsed = (isWanted ? tryParse(part) : null);
      if(parsed == null)
      {
        return { type: "skip" };
      }
      if(
        finished != null
        && finished.total === parsed.total
        && finished.chunks.get(parsed.index) === parsed.chunk
      )
      {
        return { type: "skip" };
      }
      if(total !== parsed.total)
      {
        chunks = new Map();
        total = parsed.total;
      }
      if(chunks.get(parsed.index) === parsed.chunk)
      {
        return { type: "skip" };
      }
      // 同じ番号で違う断片が来たら、別の送信に切り替わったとみなして集め直す。
      if(chunks.has(parsed.index))
      {
        chunks = new Map();
      }
      chunks.set(parsed.index, parsed.chunk);
      if(chunks.size < parsed.total)
      {
        return {
          type: "reading",
          dataType,
          progress: { readCount: chunks.size, totalCount: parsed.total },
        };
      }
      let text = "";
      for(let i = 0; i < parsed.total; i++)
      {
        text += chunks.get(i) ?? "";
      }
      finished = { total: parsed.total, chunks };
      chunks = new Map();
      total = null;
      try
      {
        return { type: "finish", dataType, body: fromBase64(text) };
      }
      catch
      {
        // 揃っても base64 として戻せなければ、壊れていたとして読まない。
        return { type: "skip" };
      }
    };
  }
}

interface Finished
{
  readonly total: number;
  readonly chunks: ReadonlyMap<number, string>;
}

interface Parsed
{
  readonly index: number;
  readonly total: number;
  readonly chunk: string;
}

// <番号>|<全部の数>|<base64 の断片> として読む。この形でなければ null。
function tryParse(part: Uint8Array): Parsed | null
{
  let text: string;
  try
  {
    text = new TextDecoder("utf-8", { fatal: true }).decode(part);
  }
  catch
  {
    return null;
  }
  const match = /^(0|[1-9][0-9]*)\|([1-9][0-9]*)\|([A-Za-z0-9+/=]*)$/.exec(text);
  if(match == null)
  {
    return null;
  }
  const index = Number(match[1]);
  const total = Number(match[2]);
  if(total > MAX_TOTAL || index >= total)
  {
    return null;
  }
  return { index, total, chunk: match[3] ?? "" };
}

// 標準の base64（stage-0 の base64.b64decode で戻せる形）。
function toBase64(bytes: Uint8Array): string
{
  let binary = "";
  for(const byte of bytes)
  {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

// base64 を戻す。戻せなければ例外を投げる。
function fromBase64(text: string): Uint8Array
{
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

// 番号の順に、終わりなく繰り返す。
function* cycle(parts: readonly Uint8Array[]): Generator<Uint8Array, never, undefined>
{
  for(let i = 0; ; i = (i + 1) % parts.length)
  {
    yield parts[i]!;
  }
}
