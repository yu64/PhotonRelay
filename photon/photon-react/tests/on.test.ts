import { describe, expect, it } from "vitest";
import { DataFormat } from "photon-core";
import { on } from "photon-react/on";

describe("on", () => {
  it("本体を形式で戻して、ハンドラに渡す", () => {
    const received: string[] = [];
    const listener = on(DataFormat.TEXT, (text) => received.push(text));

    listener.onReceive(DataFormat.TEXT.encode("hello"));

    expect(received).toEqual(["hello"]);
  });

  it("形式で戻せない本体なら、ハンドラを呼ばない", () => {
    const received: string[] = [];
    const listener = on(DataFormat.TEXT, (text) => received.push(text));
    // UTF-8 として読めないバイト列。
    const broken = new Uint8Array([0xff, 0xfe]);

    listener.onReceive(broken);

    expect(received).toEqual([]);
  });

  it("渡した形式をそのまま持つ", () => {
    const listener = on(DataFormat.FILE, () => undefined);

    expect(listener.format).toBe(DataFormat.FILE);
  });
});
