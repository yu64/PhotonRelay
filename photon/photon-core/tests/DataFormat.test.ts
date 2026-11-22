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
});
