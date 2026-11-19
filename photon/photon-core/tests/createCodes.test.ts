import { describe, it, expect } from "vitest";
import type { CodeFormat } from "photon-core/CodeFormat";
import { DataFormat } from "photon-core/DataFormat";
import { createCodes } from "photon-core/createCodes";
import { FrameEnvelopeFormat } from "photon-core/envelope/FrameEnvelopeFormat";

// 中身をそのまま文字にして持つだけの、試し用の2次元コード。
const hexCodeFormat: CodeFormat = {
  draw(data)
  {
    return { markup: [...data].map((b) => b.toString(16).padStart(2, "0")).join("") };
  },
  async detect()
  {
    return [];
  },
};

function hexToBytes(hex: string): Uint8Array
{
  return new Uint8Array((hex.match(/../g) ?? []).map((h) => parseInt(h, 16)));
}

describe("createCodes", () =>
{
  it("作った絵の中身を集めると元の値に戻る", () =>
  {
    const text = "光で運ぶ".repeat(200);
    const result = createCodes(text, DataFormat.TEXT, hexCodeFormat);
    const merge = FrameEnvelopeFormat.createMerger([DataFormat.TEXT.type]);
    const finished = result.codes.take(result.completeCount).toArray()
      .map((image) => merge(hexToBytes(image.markup)))
      .find((r) => r.type === "finish");
    expect(finished?.type).toBe("finish");
    if(finished?.type === "finish")
    {
      expect(finished.dataType).toBe("photon.text");
      expect(DataFormat.TEXT.decode(finished.body)).toBe(text);
    }
  });
});
