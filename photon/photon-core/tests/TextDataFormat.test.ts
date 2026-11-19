import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";

describe("TextDataFormat", () =>
{
  it("日本語を含む文字列を往復する", () =>
  {
    const text = "こんにちは photon 👋";
    expect(DataFormat.TEXT.decode(DataFormat.TEXT.encode(text))).toBe(text);
  });

  it("空文字も往復する", () =>
  {
    expect(DataFormat.TEXT.decode(DataFormat.TEXT.encode(""))).toBe("");
  });

  it("UTF-8 として読めなければ null", () =>
  {
    expect(DataFormat.TEXT.decode(new Uint8Array([0xff, 0xfe, 0x80]))).toBeNull();
  });
});
