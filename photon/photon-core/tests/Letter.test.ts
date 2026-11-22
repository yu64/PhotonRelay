import { describe, it, expect } from "vitest";
import * as Letter from "photon-core/envelope/Letter";
import { crc32 } from "photon-core/util/crc32";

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
    expect(d.payload).toEqual(payload);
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

  it("ヘッダの値が書ける範囲の外なら、書かずに弾く", () => {
    const letter = {
      dataType: 1,
      sessionId: 1,
      seed: 2,
      k: 3,
      totalLen: 4,
      payload: new Uint8Array([1, 2, 3]),
    };

    const bigSessionId = () => Letter.encode({ ...letter, sessionId: 0x10000 });
    const bigSeed = () => Letter.encode({ ...letter, seed: 0x100000000 });
    const negativeK = () => Letter.encode({ ...letter, k: -1 });
    const fractionTotalLen = () => Letter.encode({ ...letter, totalLen: 1.5 });
    const largest = () => Letter.encode({
      ...letter,
      dataType: 0xffffffff,
      sessionId: 0xffff,
    });

    expect(bigSessionId).toThrow(/sessionId は 0〜65535 の整数にする（65536）/);
    expect(bigSeed).toThrow(/seed は 0〜4294967295 の整数にする（4294967296）/);
    expect(negativeK).toThrow(/k は 0〜4294967295 の整数にする（-1）/);
    expect(fractionTotalLen).toThrow(
      /totalLen は 0〜4294967295 の整数にする（1.5）/
    );
    expect(largest).not.toThrow();
  });
});
