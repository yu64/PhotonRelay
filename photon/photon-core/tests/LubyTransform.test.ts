import { describe, it, expect } from "vitest";
import * as LubyTransform from "photon-core/envelope/LubyTransform";

// 決定的な擬似乱数（テストを再現可能にし、ミューテーション結果を安定させる）。
function makeRng(seed: number): () => number
{
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s;
  };
}

function fillBytes(n: number, seed: number): Uint8Array
{
  const r = makeRng(seed);
  const a = new Uint8Array(n);
  for(let i = 0; i < n; i++)
  {
    a[i] = r() & 0xff;
  }
  return a;
}

describe("LubyTransform", () => {
  it("順不同＋重複＋3割ロスでも byte一致で復元", () => {
    const data = fillBytes(3000, 7);
    const enc = new LubyTransform.LtEncoder(data, 80);
    const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);
    const rng = makeRng(99);
    const order: number[] = [];
    for(let s = 0; s < enc.k * 4; s++)
    {
      order.push(s, s);
    }
    for(let i = order.length - 1; i > 0; i--)
    {
      const j = rng() % (i + 1);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }

    for(const s of order)
    {
      if(dec.isDone())
      {
        break;
      }
      if(rng() % 10 < 3)
      {
        continue;
      }
      dec.addSymbol(s, enc.createSymbol(s));
    }

    expect(dec.isDone()).toBe(true);
    expect(dec.getResult()).toEqual(data);
  });

  it("K=1 は全 symbol が同一（単一ブロック経路）", () => {
    const data = fillBytes(50, 3);
    const enc = new LubyTransform.LtEncoder(data, 256);

    const s0 = enc.createSymbol(0);
    const s5 = enc.createSymbol(5);
    const s123 = enc.createSymbol(123);

    expect(enc.k).toBe(1);
    expect(s5).toEqual(s0);
    expect(s123).toEqual(s0);
  });

  it("未完了は result throw・progress 0", () => {
    const data = fillBytes(500, 1);
    const enc = new LubyTransform.LtEncoder(data, 64);

    const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);

    expect(() => dec.getResult()).toThrow();
    expect(dec.getProgress()).toBe(0);
  });

  it("完了で progress 1", () => {
    const data = fillBytes(500, 1);
    const enc = new LubyTransform.LtEncoder(data, 64);
    const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);

    let s = 0;
    while(!dec.isDone() && s < enc.k * 6)
    {
      dec.addSymbol(s, enc.createSymbol(s));
      s++;
    }

    expect(dec.isDone()).toBe(true);
    expect(dec.getProgress()).toBe(1);
  });

  it("blockSize と k は 1 以上の整数", () => {
    const data = new Uint8Array([1, 2, 3]);
    const zeroBlockSize = () => new LubyTransform.LtEncoder(data, 0);
    const fractionBlockSize = () => new LubyTransform.LtEncoder(data, 1.5);
    const zeroK = () => new LubyTransform.LtDecoder(0, 0);

    expect(zeroBlockSize).toThrow(/blockSize は 1 以上の整数にする（0）/);
    expect(fractionBlockSize).toThrow(/blockSize は 1 以上の整数にする（1.5）/);
    expect(zeroK).toThrow(/k は 1 以上の整数にする（0）/);
  });

  it("payload の長さが前と違えば throw", () => {
    const data = fillBytes(500, 1);
    const enc = new LubyTransform.LtEncoder(data, 64);
    const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);
    dec.addSymbol(0, enc.createSymbol(0));

    const addShort = () => dec.addSymbol(1, enc.createSymbol(1).subarray(0, 63));

    expect(addShort).toThrow(/payload の長さが違う（63、前は 64）/);
  });

  it("countBlocks は LtEncoder の k と同じ", () => {
    const sizes = [0, 1, 63, 64, 65, 500];

    const counts = sizes.map((n) => LubyTransform.countBlocks(n, 64));
    const ks = sizes.map((n) => new LubyTransform.LtEncoder(
      new Uint8Array(n),
      64
    ).k);

    expect(counts).toEqual([1, 1, 1, 1, 2, 8]);
    expect(counts).toEqual(ks);
  });
});

describe("countToComplete", () => {
  it("中身を使って復号したときと同じ枚数になる", () => {
    for(const n of [1, 255, 256, 257, 3000, 20000])
    {
      const enc = new LubyTransform.LtEncoder(fillBytes(n, n), 256);
      const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);

      let count = 0;
      while(!dec.isDone() && count < enc.k * 6)
      {
        dec.addSymbol(count, enc.createSymbol(count));
        count++;
      }

      expect(dec.isDone()).toBe(true);
      expect(LubyTransform.countToComplete(enc.k)).toBe(count);
    }
  });
});
