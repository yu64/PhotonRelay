import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { PeerSendStatus } from "@/p2p/PeerSendStatus";
import type { PeerState } from "@/p2p/usePeerConnection";

// 受信画面の P2P の状態が、送っている途中で切れたときに、わけを出し続けるかを試す。
// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SEND_ERROR_MESSAGE = "通り道が閉じている";

// 名乗っただけ（READY）で、失敗も無い状態。ほかの値は試すものごとに上書きする。
function fakePeer(overrides: Partial<PeerState>): PeerState
{
  const nothing = (): void => undefined;
  return {
    myId: "a8f3-k2q9",
    status: "READY",
    peerId: null,
    peerName: null,
    progress: null,
    error: null,
    start: nothing,
    connect: nothing,
    disconnect: nothing,
    sendFile: nothing,
    sendFiles: nothing,
    ...overrides,
  };
}

let root: Root | null = null;

async function render(peer: PeerState): Promise<HTMLElement>
{
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root?.render(createElement(PeerSendStatus, { peer })));
  return container;
}

describe("PeerSendStatus", () => {
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
  });

  it("送っている途中で切れて READY に戻っても、失敗のわけを P2P の画面と同じ言葉で出す", async () => {
    const peer = fakePeer({ error: new Error(SEND_ERROR_MESSAGE) });

    const container = await render(peer);

    expect(container.textContent).toContain(SEND_ERROR_MESSAGE);
    expect(container.textContent).toContain("未接続");
    expect(container.textContent).not.toContain("接続済み");
  });

  it("つながっていなくて失敗も無ければ、何も出さない", async () => {
    const peer = fakePeer({});

    const container = await render(peer);

    expect(container.textContent).toBe("");
  });

  it("つながっていて送っていなければ、接続の行だけを出す", async () => {
    const peer = fakePeer({ status: "CONNECTED", peerId: "x7m2-p8d4", peerName: "スマホ" });

    const container = await render(peer);

    expect(container.textContent).toContain("スマホと接続済み");
    expect(container.querySelector("[role=progressbar]")).toBeNull();
  });
});
