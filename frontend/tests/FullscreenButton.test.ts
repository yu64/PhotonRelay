import { act, createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FullscreenButton } from "@/ui/FullscreenButton";

// 全画面のボタンが、全画面にできない端末（iPhone の Safari）や断られたときに、
// 例外を出さずにわけを知らせるかを試す。
// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNSUPPORTED_MESSAGE = "この端末では全画面にできません。このまま読み取ってください";
const REJECTED_MESSAGE = "全画面にできませんでした";

let root: Root | null = null;
let container: HTMLElement | null = null;
let onError = vi.fn();
// クリックの中で投げられ、React が window に知らせた例外。
let thrown: unknown[] = [];

function recordError(event: ErrorEvent): void
{
  thrown.push(event.error);
  event.preventDefault();
}

// 全画面にする欄の代わり。requestFullscreen と webkitRequestFullscreen を差し替える。
function fakeStage(
  request: (() => Promise<void>) | undefined,
  webkitRequest: (() => void) | undefined
): HTMLDivElement
{
  const stage = document.createElement("div");
  Object.defineProperty(stage, "requestFullscreen", { configurable: true, value: request });
  Object.defineProperty(stage, "webkitRequestFullscreen", {
    configurable: true,
    value: webkitRequest,
  });
  return stage;
}

async function render(stage: HTMLDivElement): Promise<void>
{
  container = document.createElement("div");
  root = createRoot(container);
  const target = createRef<HTMLDivElement>();
  target.current = stage;
  const button = createElement(FullscreenButton, { target, disabled: false, onError });
  await act(async () => root?.render(button));
}

async function press(): Promise<void>
{
  const button = container?.querySelector("button");
  if(button == null)
  {
    throw new Error("全画面のボタンが無い");
  }
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

describe("FullscreenButton", () => {
  beforeEach(() => {
    onError = vi.fn();
    thrown = [];
    window.addEventListener("error", recordError);
  });

  afterEach(async () => {
    window.removeEventListener("error", recordError);
    await act(async () => root?.unmount());
    root = null;
    container = null;
  });

  it("全画面にする手段が無い端末では、例外を出さずに「全画面にできません」を出す", async () => {
    await render(fakeStage(undefined, undefined));

    await press();

    expect(thrown).toEqual([]);
    expect(onError).toHaveBeenLastCalledWith(UNSUPPORTED_MESSAGE);
  });

  it("全画面を断られたら、「全画面にできませんでした」を出す", async () => {
    const request = vi.fn(() => Promise.reject(new TypeError("Permissions check failed")));
    await render(fakeStage(request, undefined));

    await press();

    expect(request).toHaveBeenCalledOnce();
    expect(thrown).toEqual([]);
    expect(onError).toHaveBeenLastCalledWith(REJECTED_MESSAGE);
  });

  it("webkitRequestFullscreen しか無い端末では、それで全画面にする", async () => {
    const webkitRequest = vi.fn();
    await render(fakeStage(undefined, webkitRequest));

    await press();

    expect(webkitRequest).toHaveBeenCalledOnce();
    expect(thrown).toEqual([]);
    expect(onError).toHaveBeenLastCalledWith(null);
  });

  it("全画面にできたら、前のわけを消す", async () => {
    const request = vi.fn(() => Promise.resolve());
    await render(fakeStage(request, undefined));

    await press();

    expect(request).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenLastCalledWith(null);
  });
});
