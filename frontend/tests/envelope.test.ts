import { describe, it, expect } from "vitest";
import { wrap, unwrap } from "../src/envelope";

describe("envelope", () =>
{
  it("名前とデータを往復する", () =>
  {
    const data = new Uint8Array([1, 2, 3, 255, 0, 42]);
    const r = unwrap(wrap("photo.png", data));
    expect(r.name).toBe("photo.png");
    expect([...r.data]).toEqual([...data]);
  });

  it("名前なし（テキスト）も往復する", () =>
  {
    const r = unwrap(wrap("", new TextEncoder().encode("hello")));
    expect(r.name).toBe("");
    expect(new TextDecoder().decode(r.data)).toBe("hello");
  });

  it("日本語ファイル名も保持する", () =>
  {
    const r = unwrap(wrap("メモ.txt", new Uint8Array([9])));
    expect(r.name).toBe("メモ.txt");
    expect([...r.data]).toEqual([9]);
  });
});
