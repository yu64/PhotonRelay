import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RECONNECT_ATTEMPTS, PeerJsBroker, RECONNECT_MAX_DELAY } from "photon-p2p/PeerJsBroker";
import type { PeerBrokerListener } from "photon-p2p/PeerJsBroker";

// PeerJS の Peer の偽物。本物の仲介サーバーにはつながない。
// 作られた順に peers に入る。名乗れたこと（open）や線が切れたことは、テストから起こす。
const { FakePeer, FakeConnection, peers } = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;

  class FakePeer
  {
    public destroyed = false;
    public disconnected = false;
    // つなぎ直すと、また名乗りに行っている（線は切れていない）状態になる。
    public readonly reconnect = vi.fn(() => {
      this.disconnected = false;
    });

    private readonly handlers: { event: string; handler: Handler; isOnce: boolean }[] = [];

    public constructor()
    {
      peers.push(this);
    }

    public on(event: string, handler: Handler): this
    {
      this.handlers.push({ event, handler, isOnce: false });
      return this;
    }

    public once(event: string, handler: Handler): this
    {
      this.handlers.push({ event, handler, isOnce: true });
      return this;
    }

    public off(event: string, handler: Handler): this
    {
      const index = this.handlers.findIndex(
        (each) => each.event === event && each.handler === handler
      );
      if(index >= 0)
      {
        this.handlers.splice(index, 1);
      }
      return this;
    }

    public emit(event: string, ...args: unknown[]): void
    {
      for(const each of this.handlers.filter((entry) => entry.event === event))
      {
        if(each.isOnce)
        {
          this.off(event, each.handler);
        }
        each.handler(...args);
      }
    }

    // 本物と同じく、閉じるときは先に disconnect して "disconnected" を出し、そのあとで destroyed になる。
    public destroy(): void
    {
      if(this.destroyed)
      {
        return;
      }
      if(!this.disconnected)
      {
        this.disconnected = true;
        this.emit("disconnected");
      }
      this.destroyed = true;
      this.emit("close");
    }

    // 仲介サーバーとの線が切れた。本物は Network の失敗を出してから disconnect する。
    public loseServer(): void
    {
      const error = Object.assign(new Error("Lost connection to server."), { type: "network" });
      this.emit("error", error);
      this.disconnected = true;
      this.emit("disconnected");
    }
  }

  // PeerJS の DataConnection の偽物。serialization は相手がつなぐときに決めた形式。
  class FakeConnection
  {
    public readonly peer = "photonrelay-ABCD";
    public readonly serialization: string;
    public readonly close = vi.fn();

    private readonly handlers: { event: string; handler: Handler }[] = [];

    public constructor(serialization: string)
    {
      this.serialization = serialization;
    }

    public on(event: string, handler: Handler): this
    {
      this.handlers.push({ event, handler });
      return this;
    }

    public emit(event: string, ...args: unknown[]): void
    {
      for(const each of this.handlers.filter((entry) => entry.event === event))
      {
        each.handler(...args);
      }
    }
  }

  const peers: FakePeer[] = [];
  return { FakePeer, FakeConnection, peers };
});

vi.mock("peerjs", () => ({ Peer: FakePeer }));

type FakeListener = PeerBrokerListener & {
  onConnection: ReturnType<typeof vi.fn>;
  onError: ReturnType<typeof vi.fn>;
  onReconnect: ReturnType<typeof vi.fn>;
};

function createListener(): FakeListener
{
  return { onConnection: vi.fn(), onError: vi.fn(), onReconnect: vi.fn() };
}

interface Opened
{
  readonly broker: PeerJsBroker;
  readonly peer: InstanceType<typeof FakePeer>;
}

// 名乗れたところまで進めた broker と、その偽の Peer。
async function openBroker(listener: PeerBrokerListener): Promise<Opened>
{
  const opening = PeerJsBroker.open(listener);
  const peer = peers[peers.length - 1];
  peer.emit("open");
  return { broker: await opening, peer };
}

describe("PeerJsBroker のつなぎ直し", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    peers.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("線が切れても、すぐにはつなぎ直さず、1秒・2秒・4秒・8秒と間を伸ばしてつなぎ直す", async () => {
    const { peer } = await openBroker(createListener());
    const delays = [1_000, 2_000, 4_000, 8_000];

    for(const [index, delay] of delays.entries())
    {
      peer.loseServer();
      const before = peer.reconnect.mock.calls.length;
      vi.advanceTimersByTime(delay - 1);
      const justBefore = peer.reconnect.mock.calls.length;
      vi.advanceTimersByTime(1);

      expect(before).toBe(index);
      expect(justBefore).toBe(index);
      expect(peer.reconnect).toHaveBeenCalledTimes(index + 1);
    }
  });

  it("上限の回数つなぎ直しても戻らなければ、閉じて失敗を知らせる。間は上限より伸びない", async () => {
    const listener = createListener();
    const { broker, peer } = await openBroker(listener);
    for(let attempt = 1; attempt <= MAX_RECONNECT_ATTEMPTS; attempt++)
    {
      peer.loseServer();
      vi.advanceTimersByTime(RECONNECT_MAX_DELAY);
      expect(peer.reconnect).toHaveBeenCalledTimes(attempt);
    }
    listener.onError.mockClear();

    peer.loseServer();

    expect(peer.destroyed).toBe(true);
    expect(broker.isDestroyed).toBe(true);
    expect(peer.reconnect).toHaveBeenCalledTimes(MAX_RECONNECT_ATTEMPTS);
    expect(listener.onError).toHaveBeenCalledTimes(2);
    expect(listener.onError.mock.lastCall?.[0]).toBeInstanceOf(Error);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("つなぎ直せたら知らせ、回数を戻して、次に切れたときはまた1秒から待つ", async () => {
    const listener = createListener();
    const { peer } = await openBroker(listener);
    peer.loseServer();
    vi.advanceTimersByTime(1_000);
    peer.loseServer();
    vi.advanceTimersByTime(2_000);

    peer.emit("open");
    peer.loseServer();
    vi.advanceTimersByTime(999);
    const justBefore = peer.reconnect.mock.calls.length;
    vi.advanceTimersByTime(1);

    expect(listener.onReconnect).toHaveBeenCalledTimes(1);
    expect(justBefore).toBe(2);
    expect(peer.reconnect).toHaveBeenCalledTimes(3);
  });

  it("つなぎ直すのを待っているあいだに閉じたら、待ちを残さず、つなぎ直さない", async () => {
    const { broker, peer } = await openBroker(createListener());
    peer.loseServer();

    broker.destroy();
    const timers = vi.getTimerCount();
    vi.advanceTimersByTime(60_000);

    expect(timers).toBe(0);
    expect(peer.reconnect).not.toHaveBeenCalled();
  });

  it("線がつながったまま閉じても、つなぎ直さない", async () => {
    const { broker, peer } = await openBroker(createListener());

    broker.destroy();
    const timers = vi.getTimerCount();
    vi.advanceTimersByTime(60_000);

    expect(timers).toBe(0);
    expect(peer.reconnect).not.toHaveBeenCalled();
  });
});

describe("PeerJsBroker が相手からの接続を受けるとき", () => {
  beforeEach(() => {
    peers.length = 0;
  });

  it("相手が serialization を raw 以外にしてつないできたら、すぐ閉じて、open しても渡さない", async () => {
    const listener = createListener();
    const { peer } = await openBroker(listener);
    const connection = new FakeConnection("binary");

    peer.emit("connection", connection);
    const isClosedBeforeOpen = connection.close.mock.calls.length > 0;
    connection.emit("open");

    expect(isClosedBeforeOpen).toBe(true);
    expect(listener.onConnection).not.toHaveBeenCalled();
  });

  it("相手が raw でつないできたら、open したときに渡す", async () => {
    const listener = createListener();
    const { peer } = await openBroker(listener);
    const connection = new FakeConnection("raw");

    peer.emit("connection", connection);
    connection.emit("open");

    expect(connection.close).not.toHaveBeenCalled();
    expect(listener.onConnection).toHaveBeenCalledTimes(1);
    expect(listener.onConnection.mock.lastCall?.[1]).toBe("ABCD");
  });
});
