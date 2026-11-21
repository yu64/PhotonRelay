import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";

describe("TextDataFormat", () => {
  it("日本語を含む文字列を往復する", () => {
    const text = "こんにちは photon 👋";
    expect(DataFormat.Text.decode(DataFormat.Text.encode(text))).toBe(text);
  });

  it("空文字も往復する", () => {
    expect(DataFormat.Text.decode(DataFormat.Text.encode(""))).toBe("");
  });

  it("UTF-8 として読めなければ null", () => {
    const body = new Uint8Array([0xff, 0xfe, 0x80]);
    expect(DataFormat.Text.decode(body)).toBeNull();
  });
});
