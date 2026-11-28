import { afterEach, describe, it, expect, vi } from "vitest";
import type { CodeFormat } from "photon-core/CodeFormat";
import { DataFormat } from "photon-core/DataFormat";
import { createCodes } from "photon-core/createCodes";
import * as LubyTransform from "photon-core/envelope/LubyTransform";
import * as HexUtil from "photon-core/tests/HexUtil";

// 中身をそのまま文字にして持つだけの、試し用の2次元コード。
const hexCodeFormat: CodeFormat = {
  draw(data)
  {
    const hex = [...data]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return { markup: hex };
  },
  async detect()
  {
    return [];
  },
};

describe("createCodes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("作った絵の中身を集めると元の値に戻る", () => {
    const text = "光で運ぶ".repeat(200);
    const merge = DataFormat.TEXT.envelope.createMerger([DataFormat.TEXT.type]);

    const result = createCodes(text, DataFormat.TEXT, hexCodeFormat);

    const finished = result.codes.take(result.completeCount).toArray()
      .map((image) => merge(HexUtil.hexToBytes(image.markup)))
      .find((r) => r.type === "finish");
    expect(finished?.type).toBe("finish");
    if(finished?.type === "finish")
    {
      expect(finished.dataType).toBe("photon.text");
      expect(DataFormat.TEXT.decode(finished.body)).toBe(text);
    }
  });

  it("絵だけを使うなら、要る枚数は数えない", () => {
    const count = vi.spyOn(LubyTransform, "countToComplete");

    const { codes } = createCodes("光で運ぶ".repeat(200), DataFormat.TEXT, hexCodeFormat);
    codes.take(2).toArray();

    expect(count).not.toHaveBeenCalled();
  });
});
