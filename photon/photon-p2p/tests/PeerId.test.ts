import { describe, it, expect } from "vitest";
import { createPeerId, toPeerId } from "photon-p2p/PeerId";

describe("PeerId", () => {
  it("作った ID は 4文字-4文字 で、見間違えやすい文字を含まない", () => {
    for(let i = 0; i < 200; i++)
    {
      const id = createPeerId();

      expect(id).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
      expect(id).not.toMatch(/[01ilo]/);
    }
  });

  it("作った ID はそのまま読める", () => {
    const id = createPeerId();

    expect(toPeerId(id)).toBe(id);
  });

  it.each([
    ["大文字", "A8F3-K2Q9", "a8f3-k2q9"],
    ["前後の空白", "  a8f3-k2q9\n", "a8f3-k2q9"],
    ["- の抜け", "a8f3k2q9", "a8f3-k2q9"],
    ["- の代わりの空白", "a8f3 k2q9", "a8f3-k2q9"],
    ["接続用のリンク", "https://example.com/app/#/p2p?peer=a8f3-k2q9", "a8f3-k2q9"],
    ["ほかの引数の付いたリンク", "https://example.com/#/p2p?x=1&peer=a8f3-k2q9&y=2", "a8f3-k2q9"],
  ])("%s を許す", (_, input, expected) => {
    expect(toPeerId(input)).toBe(expected);
  });

  it.each([
    ["空", ""],
    ["短い", "a8f3-k2q"],
    ["長い", "a8f3-k2q9a"],
    ["使わない文字", "a8f0-k2q9"],
    ["記号", "a8f3_k2q9"],
    ["peer の無いリンク", "https://example.com/#/p2p"],
  ])("%s は null", (_, input) => {
    expect(toPeerId(input)).toBeNull();
  });
});
