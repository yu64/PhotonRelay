// PhotonRelay LT符号（設計書 §10）の TS 実装。photonrelay/fountain.py と同一仕様。
// PRNG(splitmix64) は BigInt で 64bit を厳密再現する。
// 次数サンプリングは 2^32 スケールの整数CDFで行う。
// これで Python と「同じ seed・同じデータ → 同じ symbol バイト列」になる。

// LtDecoder が持つ symbol。まだ分からない block の番号と、XOR した中身。
interface LtSymbol
{
  readonly unknown: Set<number>;
  payload: Uint8Array;
}

const MASK64 = (1n << 64n) - 1n;
const U32_RANGE = 2 ** 32;

export const DEFAULT_BLOCK_SIZE = 256;
export const DEFAULT_C = 0.1;
export const DEFAULT_DELTA = 0.5;

// =============================================================================
// MARK: block の数

// totalLen バイトを blockSize ずつに分けた block の数（k）。
// 空でも 1 にする。
export function countBlocks(totalLen: number, blockSize: number): number
{
  return Math.max(1, Math.ceil(totalLen / blockSize));
}

// =============================================================================
// MARK: 戻せる枚数

// seed 0 から順に何枚あれば戻せるか。
// どの block を XOR するかは seed と k だけで決まる。
// なので、中身を使わずに、block の番号だけで復号をなぞって数える。
export function countToComplete(
  k: number,
  c = DEFAULT_C,
  delta = DEFAULT_DELTA
): number
{
  const cdf = createCdf(k, c, delta);
  const decoded = new Array<boolean>(k).fill(false);
  // block ごとに、それを未知として含む symbol。
  const waiting: Set<number>[][] = Array.from({ length: k }, () => []);
  let count = 0;
  for(let seed = 0; ; seed++)
  {
    const indices = selection(seed, k, cdf);
    const unknown = new Set(indices.filter((i) => !decoded[i]));
    for(const i of unknown)
    {
      waiting[i].push(unknown);
    }
    const queue = (unknown.size === 1 ? [unknown] : []);
    while(queue.length > 0)
    {
      const sym = queue.pop();
      if(sym == null) break;
      if(sym.size !== 1)
      {
        continue;
      }
      const [i] = sym;
      decoded[i] = true;
      count++;
      for(const other of waiting[i])
      {
        other.delete(i);
        if(other.size === 1)
        {
          queue.push(other);
        }
      }
      waiting[i] = [];
    }
    if(count === k)
    {
      return seed + 1;
    }
  }
}

// =============================================================================
// MARK: エンコーダ

export class LtEncoder
{
  public readonly totalLen: number;
  public readonly blockSize: number;
  public readonly k: number;
  private readonly blocks: Uint8Array[];
  private readonly cdf: number[];

  public constructor(
    data: Uint8Array,
    blockSize = DEFAULT_BLOCK_SIZE,
    c = DEFAULT_C,
    delta = DEFAULT_DELTA
  )
  {
    if(!Number.isInteger(blockSize) || blockSize < 1)
    {
      throw new Error(`blockSize は 1 以上の整数にする（${blockSize}）`);
    }
    this.totalLen = data.length;
    this.blockSize = blockSize;
    this.k = countBlocks(this.totalLen, blockSize);
    this.blocks = this.split(data);
    this.cdf = createCdf(this.k, c, delta);
  }

  public createSymbol(seed: number): Uint8Array
  {
    const out = new Uint8Array(this.blockSize);
    for(const i of selection(seed, this.k, this.cdf))
    {
      xorInto(out, this.blocks[i]);
    }
    return out;
  }

  private split(data: Uint8Array): Uint8Array[]
  {
    const blocks: Uint8Array[] = [];
    for(let i = 0; i < this.k; i++)
    {
      const chunk = new Uint8Array(this.blockSize);
      const start = i * this.blockSize;
      const end = Math.min(start + this.blockSize, data.length);
      chunk.set(data.subarray(start, end));
      blocks.push(chunk);
    }
    return blocks;
  }
}

// =============================================================================
// MARK: デコーダ

export class LtDecoder
{
  public readonly k: number;
  public readonly totalLen: number;
  private readonly cdf: number[];
  private readonly decoded: (Uint8Array | null)[];
  private count: number;
  private readonly symbols: LtSymbol[];
  // 最初の payload の長さ。payload はみな同じ長さにする。
  private blockSize: number | null;

  public constructor(
    k: number,
    totalLen: number,
    c = DEFAULT_C,
    delta = DEFAULT_DELTA
  )
  {
    if(!Number.isInteger(k) || k < 1)
    {
      throw new Error(`k は 1 以上の整数にする（${k}）`);
    }
    this.k = k;
    this.totalLen = totalLen;
    this.cdf = createCdf(k, c, delta);
    this.decoded = new Array<Uint8Array | null>(k).fill(null);
    this.count = 0;
    this.symbols = [];
    this.blockSize = null;
  }

  // payload の長さが前と違うときは投げる。
  public addSymbol(seed: number, payload: Uint8Array): boolean
  {
    if(this.blockSize == null)
    {
      this.blockSize = payload.length;
    }
    else if(payload.length !== this.blockSize)
    {
      throw new Error(
        `payload の長さが違う（${payload.length}、前は ${this.blockSize}）`
      );
    }
    const unknown = new Set<number>();
    let buf = payload;
    for(const i of selection(seed, this.k, this.cdf))
    {
      const known = this.decoded[i];
      if(known !== null)
      {
        buf = xorInto(buf.slice(), known);
      }
      else
      {
        unknown.add(i);
      }
    }
    // 全部が既知の symbol は、もう何も解けないので残さない。
    if(unknown.size === 0)
    {
      return this.isDone();
    }
    this.symbols.push({ unknown, payload: buf });
    this.reduce();
    return this.isDone();
  }

  public isDone(): boolean
  {
    return this.count === this.k;
  }

  public getProgress(): number
  {
    return this.count / this.k;
  }

  public getResult(): Uint8Array
  {
    if(!this.isDone())
    {
      throw new Error("まだ復元できていない");
    }
    const first = this.decoded[0];
    const blockSize = (first !== null ? first.length : 0);
    const out = new Uint8Array(this.k * blockSize);
    for(let i = 0; i < this.k; i++)
    {
      const block = this.decoded[i];
      if(block == null) throw new Error(`block ${i} が復元できていない`);
      out.set(block, i * blockSize);
    }
    return out.slice(0, this.totalLen);
  }

  private reduce(): void
  {
    let isChanged = true;
    while(isChanged)
    {
      isChanged = false;
      for(const sym of this.symbols)
      {
        const unknown = sym.unknown;
        if(unknown.size !== 1)
        {
          continue;
        }
        const [i] = unknown;
        unknown.clear();
        if(this.decoded[i] !== null)
        {
          continue;
        }
        this.decoded[i] = sym.payload;
        this.count++;
        this.apply(i, sym.payload);
        isChanged = true;
      }
      this.dropSolved();
    }
  }

  // 解き終わった symbol（unknown が空）を外し、次からなめ直さない。
  private dropSolved(): void
  {
    let n = 0;
    for(const sym of this.symbols)
    {
      if(sym.unknown.size > 0)
      {
        this.symbols[n] = sym;
        n++;
      }
    }
    this.symbols.length = n;
  }

  private apply(i: number, block: Uint8Array): void
  {
    for(const sym of this.symbols)
    {
      const unknown = sym.unknown;
      if(unknown.has(i))
      {
        sym.payload = xorInto(sym.payload.slice(), block);
        unknown.delete(i);
      }
    }
  }
}

// =============================================================================
// MARK: 決定的 PRNG（splitmix64）

class Rng
{
  private state: bigint;

  public constructor(seed: number)
  {
    this.state = BigInt(seed) & MASK64;
  }

  public nextU64(): bigint
  {
    this.state = (this.state + 0x9e3779b97f4a7c15n) & MASK64;
    let z = this.state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
    return (z ^ (z >> 31n)) & MASK64;
  }

  public nextBelow(n: number): number
  {
    return Number(this.nextU64() % BigInt(n));
  }
}

// =============================================================================
// MARK: Robust Soliton 分布 / 選択

function createCdf(k: number, c: number, delta: number): number[]
{
  if(k === 1)
  {
    return [0, U32_RANGE];
  }
  const rho = new Array<number>(k + 1).fill(0);
  rho[1] = 1.0 / k;
  for(let i = 2; i <= k; i++)
  {
    rho[i] = 1.0 / (i * (i - 1));
  }
  const tau = new Array<number>(k + 1).fill(0);
  const r = c * Math.log(k / delta) * Math.sqrt(k);
  const pivot = (r > 0 ? Math.min(k, Math.floor(k / r)) : 0);
  for(let i = 1; i < pivot; i++)
  {
    tau[i] = r / (i * k);
  }
  if(pivot >= 1 && pivot <= k)
  {
    tau[pivot] = (r * Math.log(r / delta)) / k;
  }
  let total = 0;
  for(let i = 0; i <= k; i++)
  {
    total += rho[i] + tau[i];
  }
  const cdf = new Array<number>(k + 1).fill(0);
  let acc = 0.0;
  for(let i = 1; i <= k; i++)
  {
    acc += (rho[i] + tau[i]) / total;
    cdf[i] = Math.floor(acc * U32_RANGE);
  }
  cdf[k] = U32_RANGE;
  return cdf;
}

function sampleDegree(cdf: number[], u32: number, k: number): number
{
  for(let d = 1; d <= k; d++)
  {
    if(u32 < cdf[d])
    {
      return d;
    }
  }
  return k;
}

function pickIndices(rng: Rng, degree: number, k: number): number[]
{
  if(degree >= k)
  {
    const all: number[] = [];
    for(let i = 0; i < k; i++)
    {
      all.push(i);
    }
    return all;
  }
  const chosen = new Set<number>();
  while(chosen.size < degree)
  {
    chosen.add(rng.nextBelow(k));
  }
  return [...chosen].sort((a, b) => a - b);
}

function selection(seed: number, k: number, cdf: number[]): number[]
{
  const rng = new Rng(seed);
  const u32 = Number(rng.nextU64() >> 32n);
  const degree = sampleDegree(cdf, u32, k);
  return pickIndices(rng, degree, k);
}

function xorInto(out: Uint8Array, block: Uint8Array): Uint8Array
{
  for(let i = 0; i < out.length; i++)
  {
    out[i] ^= block[i];
  }
  return out;
}
