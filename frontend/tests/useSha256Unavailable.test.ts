import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReceivedList } from "@/received/useReceivedList";
import type { ReceivedListState } from "@/received/useReceivedList";
import { useSha256 } from "@/send/useSha256";
import { HashText } from "@/ui/HashText";
import { SHA256_UNAVAILABLE } from "@/util/HashUtil";

// http://<PCのIP> で開いたとき（安全なコンテキストでない）を真似て、crypto.subtle を消す。
// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DATA = new TextEncoder().encode("こんにちは") as Uint8Array<ArrayBuffer>;

let root: Root | null = null;
let list: ReceivedListState | null = null;
let hash: ReturnType<typeof useSha256> | undefined = undefined;

function ListProbe(): null
{
  list = useReceivedList();
  return null;
}

function HashProbe(): null
{
  hash = useSha256(DATA);
  return null;
}

function currentList(): ReceivedListState
{
  if(list == null)
  {
    throw new Error("まだ描いていない");
  }
  return list;
}

// 描いて、待っている計算（Promise）が片付くまで進める。
async function render(element: Parameters<Root["render"]>[0]): Promise<HTMLElement>
{
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root?.render(element));
  return container;
}

describe("SHA-256 を計算できないとき", () => {
  beforeEach(() => {
    list = null;
    hash = undefined;
    vi.stubGlobal("crypto", { subtle: undefined });
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    vi.unstubAllGlobals();
  });

  it("受け取ったものは、ハッシュ無しで一覧に入る", async () => {
    await render(createElement(ListProbe));

    await act(async () => currentList().add("memo.txt", DATA));

    expect(currentList().items).toHaveLength(1);
    expect(currentList().items[0].name).toBe("memo.txt");
    expect(currentList().items[0].data).toBe(DATA);
    expect(currentList().items[0].sha256).toBe(SHA256_UNAVAILABLE);
  });

  it("同じ名前でも中身が違えば、どちらも一覧に入る", async () => {
    await render(createElement(ListProbe));

    await act(async () => currentList().add("memo.txt", DATA));
    await act(async () => currentList().add("memo.txt", new Uint8Array([1, 2, 3])));
    await act(async () => currentList().add("memo.txt", DATA.slice()));

    expect(currentList().items).toHaveLength(2);
  });

  it("useSha256 は、計算中（null）ではなく、計算できない状態になる", async () => {
    await render(createElement(HashProbe));

    expect(hash).toBe(SHA256_UNAVAILABLE);
  });

  it("HashText は「計算中…」ではなく、計算できなかったことを出す", async () => {
    const container = await render(createElement(HashText, { hex: SHA256_UNAVAILABLE }));

    expect(container.textContent).not.toContain("計算中");
    expect(container.textContent).toContain("計算できませんでした");
  });

  it("テストのあとで crypto を元に戻す（ほかのテストに残さない）", () => {
    vi.unstubAllGlobals();

    expect(globalThis.crypto.subtle).toBeDefined();
  });
});
