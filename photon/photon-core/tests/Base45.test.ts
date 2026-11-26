import { describe, it, expect } from "vitest";
import * as Base45 from "photon-core/util/Base45";

const text = new TextEncoder();

describe("Base45", () => {
  // RFC 9285 の例。
  const cases: [string, string][] = [
    ["AB", "BB8"],
    ["Hello!!", "%69 VD92EX0"],
    ["base-45", "UJCLQE7W581"],
    ["ietf!", "QED8WEX0"],
  ];
  it.each(cases)("%s は %s になり、戻せる", (plain, encoded) => {
    const bytes = text.encode(plain);

    expect(Base45.encode(bytes)).toBe(encoded);
    expect(Base45.decode(encoded)).toEqual(bytes);
  });

  it("どのバイトも往復する", () => {
    const data = new Uint8Array(257).map((_, i) => i % 256);

    const decoded = Base45.decode(Base45.encode(data));

    expect(decoded).toEqual(data);
  });

  it("英数字モードで使える文字だけになる", () => {
    const data = new Uint8Array(256).map((_, i) => 255 - i);

    expect(Base45.encode(data)).toMatch(/^[0-9A-Z $%*+\-./:]*$/);
  });

  it("空でも往復する", () => {
    expect(Base45.encode(new Uint8Array(0))).toBe("");
    expect(Base45.decode("")).toEqual(new Uint8Array(0));
  });

  it("使えない文字が入っていれば null", () => {
    expect(Base45.decode("bb8")).toBeNull();
  });

  it("3 で割って 1 余る長さは null", () => {
    expect(Base45.decode("BB8B")).toBeNull();
  });

  it("2 バイトや 1 バイトに収まらない値は null", () => {
    // ":::" は 45^3 - 1 で、0xffff より大きい。
    expect(Base45.decode(":::")).toBeNull();
    // "::" は 45^2 - 1 で、0xff より大きい。
    expect(Base45.decode("::")).toBeNull();
  });
});
