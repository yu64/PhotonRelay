import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Received } from "@/received/Received";
import { ReceivedList } from "@/received/ReceivedList";
import { SHA256_UNAVAILABLE } from "@/util/HashUtil";

// 受け取ったものの一覧が、絵のプレビューをどの URL で見せるかを試す。
// SVG は data: URL（新しいタブで開いてもアプリのオリジンでスクリプトが動かない）、ほかは型の付いた blob URL。
// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PREVIEW_HREF = "blob:preview";
// "<svg/>" のバイト列。
const SVG_BYTES = [60, 115, 118, 103, 47, 62];

let root: Root | null = null;
let container: HTMLElement | null = null;
let createObjectURL = vi.fn();

function receivedImage(name: string): Received
{
  return {
    id: 1,
    kind: "image",
    name,
    data: new Uint8Array(SVG_BYTES),
    sha256: SHA256_UNAVAILABLE,
    receivedAt: new Date(),
  };
}

async function render(item: Received): Promise<void>
{
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root?.render(createElement(ReceivedList, { items: [item] })));
}

// プレビューの img の src。
function previewSrc(): string | null
{
  return container?.querySelector("img")?.getAttribute("src") ?? null;
}

describe("ReceivedList", () => {
  beforeEach(() => {
    createObjectURL = vi.fn(() => PREVIEW_HREF);
    vi.spyOn(URL, "createObjectURL").mockImplementation(createObjectURL);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    container = null;
    vi.restoreAllMocks();
  });

  it(".svg のプレビューは、blob URL を作らず image/svg+xml の data: URL で見せる", async () => {
    await render(receivedImage("logo.svg"));

    const src = previewSrc();

    expect(src).toBe(`data:image/svg+xml;base64,${btoa("<svg/>")}`);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("拡張子が大文字の .SVG でも、data: URL で見せる", async () => {
    await render(receivedImage("LOGO.SVG"));

    const src = previewSrc();

    expect(src?.startsWith("data:image/svg+xml")).toBe(true);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it(".png のプレビューは、image/png の Blob から作った blob URL で見せる", async () => {
    await render(receivedImage("photo.png"));

    const src = previewSrc();

    expect(src).toBe(PREVIEW_HREF);
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect((createObjectURL.mock.calls[0][0] as Blob).type).toBe("image/png");
  });
});
