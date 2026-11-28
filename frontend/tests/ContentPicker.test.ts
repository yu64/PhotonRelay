import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_SEND_LENGTH } from "photon";
import { ContentPicker } from "@/send/ContentPicker";
import { formatSize } from "@/util/FileUtil";

// 送るものを選ぶ場所が、読む前に大きさを確かめ、読めなかったわけを出すかを試す。
// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TOO_LARGE_MESSAGE = `大きすぎます（上限は ${formatSize(MAX_SEND_LENGTH)}）`;
const UNREADABLE_MESSAGE = "読み込めませんでした（フォルダーは送れません）";

// arrayBuffer の代わり。読もうとすると error で reject する。
function rejectWith(error: Error): () => Promise<ArrayBuffer>
{
  return () => Promise.reject(error);
}

const CANNOT_ALLOCATE = rejectWith(new RangeError("Array buffer allocation failed"));
const NOT_FOUND = rejectWith(new DOMException("could not be found", "NotFoundError"));
const NOT_READABLE = rejectWith(new DOMException("could not be read", "NotReadableError"));

// 偽のファイル。size だけを大きく見せ、arrayBuffer が呼ばれたかを記録する。
interface FakeFile
{
  readonly file: File;
  readonly arrayBuffer: ReturnType<typeof vi.fn>;
}

function fakeFile(size: number, read: () => Promise<ArrayBuffer>): FakeFile
{
  const arrayBuffer = vi.fn(read);
  const file = { name: "movie.mp4", size, type: "", arrayBuffer } as unknown as File;
  return { file, arrayBuffer };
}

let root: Root | null = null;
let container: HTMLElement | null = null;
let onPick = vi.fn();
let onError = vi.fn();

async function render(): Promise<void>
{
  container = document.createElement("div");
  root = createRoot(container);
  const picker = createElement(ContentPicker, { content: null, onPick, onError });
  await act(async () => root?.render(picker));
}

// ファイルを選ぶ input に files を入れて、change を起こす。
async function choose(file: File): Promise<void>
{
  const input = container?.querySelector("input[type=file]");
  if(input == null)
  {
    throw new Error("ファイルを選ぶ input が無い");
  }
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

// 画面に貼り付ける。
async function paste(files: readonly File[], text: string): Promise<void>
{
  const event = new Event("paste");
  Object.defineProperty(event, "clipboardData", { value: { files, getData: () => text } });
  await act(async () => window.dispatchEvent(event));
}

describe("ContentPicker", () => {
  beforeEach(() => {
    onPick = vi.fn();
    onError = vi.fn();
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    container = null;
  });

  it("上限を超えるファイルは、読まずに「大きすぎます」を出す", async () => {
    await render();
    const large = fakeFile(MAX_SEND_LENGTH + 1, CANNOT_ALLOCATE);

    await choose(large.file);

    expect(large.arrayBuffer).not.toHaveBeenCalled();
    expect(onError).toHaveBeenLastCalledWith(TOO_LARGE_MESSAGE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("貼り付けた上限を超えるファイルも、読まずに「大きすぎます」を出す", async () => {
    await render();
    const large = fakeFile(MAX_SEND_LENGTH + 1, CANNOT_ALLOCATE);

    await paste([large.file], "");

    expect(large.arrayBuffer).not.toHaveBeenCalled();
    expect(onError).toHaveBeenLastCalledWith(TOO_LARGE_MESSAGE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("読めないファイル（フォルダーなど）は、読めなかったわけを出す", async () => {
    await render();
    const folder = fakeFile(0, NOT_FOUND);

    await choose(folder.file);

    expect(onError).toHaveBeenLastCalledWith(UNREADABLE_MESSAGE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("貼り付けた読めないファイルも、読めなかったわけを出す", async () => {
    await render();
    const broken = fakeFile(3, NOT_READABLE);

    await paste([broken.file], "");

    expect(onError).toHaveBeenLastCalledWith(UNREADABLE_MESSAGE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("上限までのファイルは、読んで選ぶ", async () => {
    await render();
    const small = fakeFile(3, () => Promise.resolve(new Uint8Array([1, 2, 3]).buffer));

    await choose(small.file);

    expect(small.arrayBuffer).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenLastCalledWith(null);
    expect(onPick).toHaveBeenCalledOnce();
    expect(onPick.mock.calls[0][0]).toMatchObject({ kind: "file", file: { name: "movie.mp4" } });
  });

  it("貼り付けた上限を超えるテキストは、「大きすぎます」を出す", async () => {
    await render();

    await paste([], "a".repeat(MAX_SEND_LENGTH + 1));

    expect(onError).toHaveBeenLastCalledWith(TOO_LARGE_MESSAGE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("貼り付けたテキストは、選ぶ", async () => {
    await render();

    await paste([], "こんにちは");

    expect(onError).toHaveBeenLastCalledWith(null);
    expect(onPick).toHaveBeenCalledOnce();
    expect(onPick.mock.calls[0][0]).toMatchObject({ kind: "text", text: "こんにちは" });
  });
});
