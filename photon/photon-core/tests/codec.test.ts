import { describe, it, expect } from "vitest";
import * as LubyTransform from "photon-core/envelope/LubyTransform";
import * as Letter from "photon-core/envelope/Letter";
import * as Base64 from "photon-core/util/Base64";
import { crc32 } from "photon-core/util/Crc32";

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

function eq(a: Uint8Array, b: Uint8Array): boolean
{
  if(a.length !== b.length)
  {
    return false;
  }
  for(let i = 0; i < a.length; i++)
  {
    if(a[i] !== b[i])
    {
      return false;
    }
  }
  return true;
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
      dec.addSymbol(s, enc.symbol(s));
    }

    expect(dec.isDone()).toBe(true);
    expect(eq(dec.result(), data)).toBe(true);
  });

  it("K=1 は全 symbol が同一（単一ブロック経路）", () => {
    const data = fillBytes(50, 3);
    const enc = new LubyTransform.LtEncoder(data, 256);

    const s0 = enc.symbol(0);
    const s5 = enc.symbol(5);
    const s123 = enc.symbol(123);

    expect(enc.k).toBe(1);
    expect(eq(s5, s0)).toBe(true);
    expect(eq(s123, s0)).toBe(true);
  });

  it("未完了は result throw・progress 0", () => {
    const data = fillBytes(500, 1);
    const enc = new LubyTransform.LtEncoder(data, 64);

    const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);

    expect(() => dec.result()).toThrow();
    expect(dec.progress()).toBe(0);
  });

  it("完了で progress 1", () => {
    const data = fillBytes(500, 1);
    const enc = new LubyTransform.LtEncoder(data, 64);
    const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);

    let s = 0;
    while(!dec.isDone() && s < enc.k * 6)
    {
      dec.addSymbol(s, enc.symbol(s));
      s++;
    }

    expect(dec.isDone()).toBe(true);
    expect(dec.progress()).toBe(1);
  });
});

describe("countToComplete", () => {
  it("中身を使って復号したときと同じ枚数になる", () => {
    for(const n of [1, 255, 256, 257, 3000, 20000])
    {
      const enc = new LubyTransform.LtEncoder(fillBytes(n, n), 256);
      const dec = new LubyTransform.LtDecoder(enc.k, enc.totalLen);

      let count = 0;
      while(!dec.isDone())
      {
        dec.addSymbol(count, enc.symbol(count));
        count++;
      }

      expect(LubyTransform.countToComplete(enc.k)).toBe(count);
    }
  });
});

describe("Letter", () => {
  it("往復で全フィールドを保持する", () => {
    const payload = fillBytes(40, 2);
    const letter = {
      dataType: 0xdeadbeef,
      sessionId: 0xabcd,
      seed: 0x01020304,
      k: 0x00012345,
      totalLen: 0xfedcba98,
      payload,
    };

    const d = Letter.decode(Letter.encode(letter));

    expect(d.dataType).toBe(0xdeadbeef);
    expect(d.sessionId).toBe(0xabcd);
    expect(d.seed).toBe(0x01020304);
    expect(d.k).toBe(0x00012345);
    expect(d.totalLen).toBe(0xfedcba98);
    expect(eq(d.payload, payload)).toBe(true);
  });

  it("crc が壊れたら弾く", () => {
    const wire = Letter.encode({
      dataType: 1,
      sessionId: 1,
      seed: 2,
      k: 3,
      totalLen: 4,
      payload: new Uint8Array([1, 2, 3]),
    });
    wire[wire.length - 1] ^= 0xff;

    expect(() => Letter.decode(wire)).toThrow();
  });

  it("決まったバイトの並びになる", () => {
    const letter = {
      dataType: 0xdeadbeef,
      sessionId: 0xabcd,
      seed: 0x01020304,
      k: 0x00012345,
      totalLen: 0xfedcba98,
      payload: new Uint8Array([0xaa, 0xbb]),
    };
    // magic data_type session_id seed k total_len payload crc32 の順。
    // crc32 は Python の zlib で求めた値。
    const expected = [
      "02",
      "deadbeef",
      "abcd",
      "01020304",
      "00012345",
      "fedcba98",
      "aabb",
      "8dc64c9f",
    ].join("");

    const hex = [...Letter.encode(letter)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    expect(hex).toBe(expected);
  });

  it("magic が違えば弾く", () => {
    const body = Letter.encode({
      dataType: 1,
      sessionId: 1,
      seed: 2,
      k: 3,
      totalLen: 4,
      payload: new Uint8Array([1, 2, 3]),
    }).subarray(0, -4).slice();
    body[0] = 0x01;
    const wire = new Uint8Array(body.length + 4);
    wire.set(body);
    new DataView(wire.buffer).setUint32(body.length, crc32(body), false);

    expect(() => Letter.decode(wire)).toThrow();
  });

  it("短すぎると弾く", () => {
    expect(() => Letter.decode(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe("Base64", () => {
  it("往復する", () => {
    const data = fillBytes(300, 5);

    const encoded = Base64.encode(data);
    const decoded = Base64.decode(encoded);

    expect(eq(decoded, data)).toBe(true);
  });

  it("base64url で往復し、URL に使えない文字を含まない", () => {
    const data = fillBytes(300, 8);

    const text = Base64.encodeUrl(data);
    const decoded = Base64.decodeUrl(text);

    expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
    expect(eq(decoded!, data)).toBe(true);
  });

  it("base64url で戻せないものは null", () => {
    expect(Base64.decodeUrl("ab+c")).toBeNull();
    expect(Base64.decodeUrl("a")).toBeNull();
  });

  it("空でも往復する", () => {
    expect(Base64.decode(Base64.encode(new Uint8Array(0))).length).toBe(0);
  });
});
