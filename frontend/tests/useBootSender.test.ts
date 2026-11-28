import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CodeFormat } from "photon";
import { BOOT_FORMAT } from "@/boot/BootFormat";
import { CodeFormatContext } from "@/code/CodeFormatContext";
import { useBootSender } from "@/boot/useBootSender";
import type { BootSenderState } from "@/boot/useBootSender";

// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// stage-0 の画面と同じ間隔（useBootSender の BOOT_INTERVAL）。
const INTERVAL = 300;

// 断片がいくつかに分かれる大きさの本体。参照で比べるので、同じものを使い続ける。
const BUNDLE = new Uint8Array(1000).map((_, i) => i % 256);

// 絵は描かない。読み取りもしない。
const codeFormat: CodeFormat = {
  draw()
  {
    return { markup: "" };
  },
  async detect()
  {
    return [];
  },
};

let root: Root | null = null;
let state: BootSenderState | null = null;

function Probe(props: { readonly isRunning: boolean }): null
{
  state = useBootSender(BUNDLE, props.isRunning);
  return null;
}

function current(): BootSenderState
{
  if(state == null)
  {
    throw new Error("まだ描いていない");
  }
  return state;
}

function draw(isRunning: boolean): void
{
  act(() => {
    root?.render(createElement(
      CodeFormatContext.Provider,
      { value: codeFormat },
      createElement(Probe, { isRunning })
    ));
  });
}

// 次の QR に切り替わるまで進める。
function next(): void
{
  act(() => {
    vi.advanceTimersByTime(INTERVAL);
  });
}

describe("useBootSender", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    root = createRoot(document.createElement("div"));
  });

  afterEach(() => {
    // 偽のタイマーで張った interval を、偽のタイマーのうちに片付ける。
    act(() => root?.unmount());
    root = null;
    state = null;
    vi.useRealTimers();
  });

  it("止めてまた始めても、出した枚数で何周目かと進み具合を数える", () => {
    const total = BOOT_FORMAT.envelope.split(BUNDLE, BOOT_FORMAT.type).completeCount;
    // 1周の途中で止めるので、3枚以上に分かれていること。
    expect(total).toBeGreaterThanOrEqual(3);

    // 1枚目を出す。
    draw(true);
    // 2枚目を出して止め、また始めて3枚目を出す。
    next();
    draw(false);
    draw(true);

    expect(current().lap).toBe(1);
    expect(current().ratio).toBeCloseTo(3 / total);

    // 残りを出すと、ちょうど1周が満ちる。
    for(let i = 3; i < total; i++)
    {
      next();
    }

    expect(current().lap).toBe(1);
    expect(current().ratio).toBeCloseTo(1);

    // もう1枚で2周目に入る。
    next();

    expect(current().lap).toBe(2);
    expect(current().ratio).toBeCloseTo(1 / total);
  });
});
