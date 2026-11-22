import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";

describe("TextDataFormat", () => {
  it("日本語を含む文字列を往復する", () => {
    const text = "こんにちは photon 👋";

    const encoded = DataFormat.TEXT.encode(text);
    const decoded = DataFormat.TEXT.decode(encoded);

    expect(decoded).toBe(text);
  });

  it("空文字も往復する", () => {
    const text = "";

    const encoded = DataFormat.TEXT.encode(text);
    const decoded = DataFormat.TEXT.decode(encoded);

    expect(decoded).toBe(text);
  });

  it("先頭の BOM も消さずに往復する", () => {
    const text = "﻿abc";

    const encoded = DataFormat.TEXT.encode(text);
    const decoded = DataFormat.TEXT.decode(encoded);

    expect(decoded).toBe(text);
  });

  it("UTF-8 として読めなければ null", () => {
    const body = new Uint8Array([0xff, 0xfe, 0x80]);

    const decoded = DataFormat.TEXT.decode(body);

    expect(decoded).toBeNull();
  });
});
