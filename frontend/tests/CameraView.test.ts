import { act, createElement, Profiler } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CameraView } from "@/receive/CameraView";

// カメラの映像を映す部品が、大きさの変わらないコマで描き直さないかを試す。
// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 偽のカメラの映像。requestVideoFrameCallback で渡された関数を取っておき、テストからコマを流す。
let onFrame: VideoFrameRequestCallback | null = null;
let videoWidth = 640;
let videoHeight = 480;

let root: Root | null = null;
let renderCount = 0;
const read = vi.fn(async () => false);

// 差し替える前の HTMLVideoElement.prototype の性質。afterEach で戻す。
const STUBBED_NAMES = [
  "requestVideoFrameCallback",
  "cancelVideoFrameCallback",
  "videoWidth",
  "videoHeight",
] as const;
let originals: (PropertyDescriptor | undefined)[] = [];

// happy-dom の video には requestVideoFrameCallback が無いので、prototype に偽物を置く。
function stubVideo(): void
{
  const prototype = HTMLVideoElement.prototype;
  originals = STUBBED_NAMES.map((name) => Object.getOwnPropertyDescriptor(prototype, name));
  Object.defineProperty(prototype, "requestVideoFrameCallback", {
    configurable: true,
    value: (callback: VideoFrameRequestCallback): number => {
      onFrame = callback;
      return 1;
    },
  });
  Object.defineProperty(prototype, "cancelVideoFrameCallback", {
    configurable: true,
    value: () => undefined,
  });
  Object.defineProperty(prototype, "videoWidth", { configurable: true, get: () => videoWidth });
  Object.defineProperty(prototype, "videoHeight", { configurable: true, get: () => videoHeight });
}

function restoreVideo(): void
{
  const prototype = HTMLVideoElement.prototype;
  STUBBED_NAMES.forEach((name, i) => {
    const original = originals[i];
    if(original == null)
    {
      Reflect.deleteProperty(prototype, name);
    }
    else
    {
      Object.defineProperty(prototype, name, original);
    }
  });
}

async function render(): Promise<void>
{
  const container = document.createElement("div");
  root = createRoot(container);
  const props = { stream: new MediaStream(), read, boxes: [], overlay: null };
  const view = createElement(CameraView, props);
  const profiler = createElement(Profiler, { id: "camera", onRender: () => {
    renderCount += 1;
  } }, view);
  await act(async () => root?.render(profiler));
}

// 映像の1コマを流し、read が終わって次のコマを待つまで進める。
async function nextFrame(): Promise<void>
{
  const callback = onFrame;
  if(callback == null)
  {
    throw new Error("requestVideoFrameCallback が呼ばれていない");
  }
  onFrame = null;
  await act(async () => callback(0, {} as VideoFrameCallbackMetadata));
}

beforeEach(() => {
  onFrame = null;
  videoWidth = 640;
  videoHeight = 480;
  renderCount = 0;
  read.mockClear();
  stubVideo();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  restoreVideo();
});

describe("CameraView", () => {
  it("大きさの変わらないコマが続いても、描き直さない", async () => {
    await render();
    await nextFrame();
    // 同じ値を返した最初の1回は、React が前の更新の印を消すために一度だけ描くことがある。
    // そのため2コマ目までを数えずに置き、それより後に増えないことを見る。
    await nextFrame();
    const countAfterSecond = renderCount;

    for(let i = 0; i < 10; i++)
    {
      await nextFrame();
    }

    expect(read).toHaveBeenCalledTimes(12);
    expect(renderCount).toBe(countAfterSecond);
  });

  it("映像の大きさが変わったら、描き直して枠の大きさを合わせる", async () => {
    await render();
    await nextFrame();
    const countAfterFirst = renderCount;

    videoWidth = 1280;
    videoHeight = 720;
    await nextFrame();

    expect(renderCount).toBe(countAfterFirst + 1);
  });
});
