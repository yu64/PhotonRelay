import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";
import { EnvelopeFormat } from "photon-core/EnvelopeFormat";

describe("DataFormat", () => {
  it("TEXT は種類と封筒を持つ", () => {
    expect(DataFormat.TEXT.type).toBe("photon.text");
    expect(DataFormat.TEXT.envelope).toBe(EnvelopeFormat.FRAME);
  });

  it("FILE は種類と封筒を持つ", () => {
    expect(DataFormat.FILE.type).toBe("photon.file");
    expect(DataFormat.FILE.envelope).toBe(EnvelopeFormat.FRAME);
  });

  it("BYTES は種類と封筒を持ち、本体をそのまま運ぶ", () => {
    const content = new Uint8Array([0, 1, 0xfe, 0xff]);

    const body = DataFormat.BYTES.encode(content);
    const decoded = DataFormat.BYTES.decode(body);

    expect(DataFormat.BYTES.type).toBe("photon.bytes");
    expect(DataFormat.BYTES.envelope).toBe(EnvelopeFormat.FRAME);
    expect(body).toEqual(content);
    expect(decoded).toEqual(content);
  });

  it("BYTES の decode は写しを返す（戻したものを書き換えても本体に響かない）", () => {
    const body = new Uint8Array([1, 2, 3]);

    const decoded = DataFormat.BYTES.decode(body);
    decoded[0] = 9;

    expect(body[0]).toBe(1);
  });
});
