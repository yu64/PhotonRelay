import { describe, it, expect } from "vitest";
import * as Base64 from "photon-core/util/Base64";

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

describe("Base64", () => {
  it("往復する", () => {
    const data = fillBytes(300, 5);

    const encoded = Base64.encode(data);
    const decoded = Base64.decode(encoded);

    expect(decoded).toEqual(data);
  });

  it("base64url で往復し、URL に使えない文字を含まない", () => {
    const data = fillBytes(300, 8);

    const text = Base64.encodeUrl(data);
    const decoded = Base64.decodeUrl(text);

    expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
    expect(decoded).toEqual(data);
  });

  it("base64url で戻せないものは null", () => {
    expect(Base64.decodeUrl("ab+c")).toBeNull();
    expect(Base64.decodeUrl("a")).toBeNull();
  });

  it("空でも往復する", () => {
    expect(Base64.decode(Base64.encode(new Uint8Array(0))).length).toBe(0);
  });
});
