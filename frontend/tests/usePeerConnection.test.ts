import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileContent, PeerBrokerListener, PeerChannel, PeerChannelListener } from "photon";
import { usePeerConnection } from "@/p2p/usePeerConnection";
import type { PeerState } from "@/p2p/usePeerConnection";

// 仲介サーバーにはつながない。PeerJsBroker だけを偽物にし、作られた順に brokers に入れる。
const { FakeBroker, brokers } = vi.hoisted(() => {
  class FakeBroker
  {
    public readonly id: string;
    public readonly listener: PeerBrokerListener;
    public isDestroyed = false;
    // connect で相手につなぎに行ったもの。resolve で、その通り道が開いたことにする。
    public readonly dials: { peerId: string; resolve: (channel: PeerChannel) => void }[] = [];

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

    public connect(peerId: string): Promise<PeerChannel>
    {
      return new Promise((resolve) => this.dials.push({ peerId, resolve }));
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

const SEND_ERROR_MESSAGE = "通り道が閉じている";
const FILE: FileContent = { name: "memo.txt", data: new Uint8Array([1, 2, 3]) };

// 相手との通り道の偽物。close したあとの send は失敗する（切れた通り道と同じ）。
class FakeChannel implements PeerChannel
{
  public isClosed = false;
  private listener: PeerChannelListener | null = null;

  public send(): Promise<void>
  {
    return (this.isClosed ? Promise.reject(new Error(SEND_ERROR_MESSAGE)) : Promise.resolve());
  }

  public listen(listener: PeerChannelListener): void
  {
    this.listener = listener;
  }

  public close(): void
  {
    if(this.isClosed)
    {
      return;
    }
    this.isClosed = true;
    this.listener?.onClose();
  }
}

// 1本の通り道の、つなぎに行った側の端と、つながれた側の端。
interface FakeLink
{
  readonly dialer: FakeChannel;
  readonly accepter: FakeChannel;
}

function link(): FakeLink
{
  return { dialer: new FakeChannel(), accepter: new FakeChannel() };
}

// 片方の端で閉じたことを、向こうの端に届ける。
// 本物では届くまでに間があるので、両側がそれぞれ決め終えてから呼ぶ。
function deliverClose(target: FakeLink): void
{
  if(target.dialer.isClosed || target.accepter.isClosed)
  {
    target.dialer.close();
    target.accepter.close();
  }
}

describe("usePeerConnection の相手との線", () => {
  beforeEach(() => {
    brokers.length = 0;
    state = null;
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
  });

  it("送っている途中で切れたら、READY に戻って失敗を残し、次につながったら消す", async () => {
    const broker = await renderReady();
    const channel = new FakeChannel();
    await act(async () => broker.listener.onConnection(channel, "x7m2-p8d4"));

    await act(async () => {
      current().sendFile(FILE);
      channel.close();
    });
    const closed = current();
    await act(async () => broker.listener.onConnection(new FakeChannel(), "x7m2-p8d4"));

    expect(closed.status).toBe("READY");
    expect(closed.error?.message).toBe(SEND_ERROR_MESSAGE);
    expect(current().status).toBe("CONNECTED");
    expect(current().error).toBeNull();
  });
});

// 両側を同じテストで動かすため、描いた側ごとに状態を持つ。
const pairStates: (PeerState | null)[] = [null, null];
const pairRoots: Root[] = [];

function PairProbe(props: { readonly side: number }): null
{
  pairStates[props.side] = usePeerConnection([]);
  return null;
}

function pairState(side: number): PeerState
{
  const found = pairStates[side];
  if(found == null)
  {
    throw new Error("まだ描いていない");
  }
  return found;
}

describe("usePeerConnection で両側が同時につなぐとき", () => {
  beforeEach(() => {
    brokers.length = 0;
    pairStates.fill(null);
  });

  afterEach(async () => {
    for(const each of pairRoots)
    {
      await act(async () => each.unmount());
    }
    pairRoots.length = 0;
  });

  // 0 番が先に名乗るので、ID が小さい（a8f3-k2q2 < a8f3-k2q3）。
  it.each([
    { aIncomingFirst: true, bIncomingFirst: true },
    { aIncomingFirst: false, bIncomingFirst: false },
    { aIncomingFirst: true, bIncomingFirst: false },
    { aIncomingFirst: false, bIncomingFirst: true },
  ])(
    "相手からのものが先に開くのが A: $aIncomingFirst B: $bIncomingFirst でも、ID の小さい A から張った1本が両側に残る",
    async ({ aIncomingFirst, bIncomingFirst }) => {
      for(const side of [0, 1])
      {
        const created = createRoot(document.createElement("div"));
        pairRoots.push(created);
        await act(async () => created.render(createElement(PairProbe, { side })));
        await act(async () => pairState(side).start());
      }
      const [a, b] = brokers;
      await act(async () => {
        pairState(0).connect(b.id);
        pairState(1).connect(a.id);
      });
      const aToB = link();
      const bToA = link();
      const incomingToA = (): void => a.listener.onConnection(bToA.accepter, b.id);
      const incomingToB = (): void => b.listener.onConnection(aToB.accepter, a.id);

      if(aIncomingFirst)
      {
        await act(async () => incomingToA());
      }
      if(bIncomingFirst)
      {
        await act(async () => incomingToB());
      }
      await act(async () => {
        a.dials[0].resolve(aToB.dialer);
        b.dials[0].resolve(bToA.dialer);
      });
      if(!aIncomingFirst)
      {
        await act(async () => incomingToA());
      }
      if(!bIncomingFirst)
      {
        await act(async () => incomingToB());
      }
      await act(async () => {
        deliverClose(aToB);
        deliverClose(bToA);
      });

      expect(a.id < b.id).toBe(true);
      expect(aToB.dialer.isClosed).toBe(false);
      expect(bToA.dialer.isClosed).toBe(true);
      expect(pairState(0).status).toBe("CONNECTED");
      expect(pairState(0).peerId).toBe(b.id);
      expect(pairState(1).status).toBe("CONNECTED");
      expect(pairState(1).peerId).toBe(a.id);
    }
  );
});
