import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeerBrokerListener } from "photon";
import { usePeerConnection } from "@/p2p/usePeerConnection";
import type { PeerState } from "@/p2p/usePeerConnection";

// 仲介サーバーにはつながない。PeerJsBroker だけを偽物にし、作られた順に brokers に入れる。
const { FakeBroker, brokers } = vi.hoisted(() => {
  class FakeBroker
  {
    public readonly id: string;
    public readonly listener: PeerBrokerListener;
    public isDestroyed = false;

    public constructor(id: string, listener: PeerBrokerListener)
    {
      this.id = id;
      this.listener = listener;
    }

    public static open(listener: PeerBrokerListener): Promise<FakeBroker>
    {
      const broker = new FakeBroker(`a8f3-k2q${brokers.length + 2}`, listener);
      brokers.push(broker);
      return Promise.resolve(broker);
    }

    public destroy(): void
    {
      this.isDestroyed = true;
    }
  }

  const brokers: FakeBroker[] = [];
  return { FakeBroker, brokers };
});

vi.mock("photon", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  PeerJsBroker: FakeBroker,
}));

// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let state: PeerState | null = null;

function Probe(): null
{
  state = usePeerConnection([]);
  return null;
}

function current(): PeerState
{
  if(state == null)
  {
    throw new Error("まだ描いていない");
  }
  return state;
}

// 描いて、仲介サーバーに名乗ったところ（READY）まで進める。
async function renderReady(): Promise<InstanceType<typeof FakeBroker>>
{
  root = createRoot(document.createElement("div"));
  await act(async () => root?.render(createElement(Probe)));
  await act(async () => current().start());
  return brokers[brokers.length - 1];
}

describe("usePeerConnection の仲介サーバーとの線", () => {
  beforeEach(() => {
    brokers.length = 0;
    state = null;
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
  });

  it("仲介サーバーにつなぎ直せず閉じたと知らされたら、FAILED になり、また start できる", async () => {
    const broker = await renderReady();
    const lost = new Error("仲介サーバーにつながりません");

    await act(async () => {
      broker.isDestroyed = true;
      broker.listener.onError(lost);
    });
    const failed = current();
    await act(async () => current().start());

    expect(failed.status).toBe("FAILED");
    expect(failed.error).toBe(lost);
    expect(failed.myId).toBeNull();
    expect(brokers).toHaveLength(2);
    expect(current().status).toBe("READY");
    expect(current().myId).toBe(brokers[1].id);
  });

  it("閉じていない broker の失敗では READY のままで、つなぎ直せたら失敗の表示を消す", async () => {
    const broker = await renderReady();

    await act(async () => broker.listener.onError(new Error("仲介サーバーにつながりません")));
    const failing = current();
    await act(async () => broker.listener.onReconnect());

    expect(failing.status).toBe("READY");
    expect(failing.error).not.toBeNull();
    expect(current().status).toBe("READY");
    expect(current().error).toBeNull();
  });
});
