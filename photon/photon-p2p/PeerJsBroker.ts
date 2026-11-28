import { Peer } from "peerjs";
import type { PeerError } from "peerjs";
import type { PeerChannel } from "photon-p2p/PeerChannel";
import { createPeerId } from "photon-p2p/PeerId";
import { PeerJsChannel } from "photon-p2p/PeerJsChannel";

// 仲介サーバーでは、ほかのアプリの ID とぶつからないよう、この前置きを付けて名乗る。
// 画面に出す ID には付けない。
const ID_PREFIX = "photonrelay-";

// 端末どうしで使う PeerJS の形式。バイト列をそのまま運ぶ。相手からの接続もこれだけを受ける。
// peerjs の SerializationType.None と同じ値。
const SERIALIZATION = "raw";

// 相手につなぎに行って、これだけ待ってもつながらなければ諦める。
const CONNECT_TIMEOUT = 20_000;

// ID がほかで使われていたときに、作り直して名乗る回数の上限。
const MAX_OPEN_ATTEMPTS = 3;

// 仲介サーバーとの線が切れたときに、つなぎ直すまでの最初の待ち。つなぎ直すたびに倍にする。
// 線が戻らない（機内モード・Wi-Fi が切れたまま）あいだに、待ちなしでつなぎ直し続けないため。
export const RECONNECT_FIRST_DELAY = 1_000;
// つなぎ直すまでの待ちの上限。倍にし続けると、線が戻ってもなかなかつなぎ直さなくなるため。
export const RECONNECT_MAX_DELAY = 30_000;
// 続けてつなぎ直す回数の上限。1・2・4・8・16・30・30・30 秒で、約2分待っても戻らなければ諦めて閉じる。
// それより長く待たせるより、画面に「仲介サーバーにつなぎ直す」を出して、人に任せるため。
export const MAX_RECONNECT_ATTEMPTS = 8;

// 仲介サーバーにつながらないときの言葉。
const SERVER_UNREACHABLE_MESSAGE = "仲介サーバーにつながりません。インターネットにつながっているか確かめてください";

export interface PeerBrokerListener
{
  // 相手からつないできた。要らなければ channel.close() する。
  onConnection(channel: PeerChannel, peerId: string): void;
  // 仲介サーバーとのあいだの失敗。isDestroyed なら、この broker はもう使えない。
  // そうでなければ、つなぎ直しているところ（つなぎ直せたら onReconnect が来る）。
  onError(error: Error): void;
  // 切れた仲介サーバーとの線を、つなぎ直せた。
  onReconnect(): void;
}

// PeerJS の仲介サーバー（既定は PeerJS の無料のサーバー）を使って、相手を ID で探してつなぐ。
// サーバーを通るのはつなぐための情報だけで、本体は端末どうしで直接運ぶ（設計書 §11）。
// 使い終えたら destroy する。
export class PeerJsBroker
{
  public readonly id: string;
  private readonly peer: Peer;
  // つなぎに行っている途中のもの。相手が見つからない失敗は peer の側に来るので、ここから知らせる。
  private readonly connecting = new Set<(error: Error) => void>();
  // 仲介サーバーに続けてつなぎ直した回数。つなぎ直せたら 0 に戻す。
  private reconnectAttempts = 0;
  // つなぎ直すのを待っているもの。閉じるときに止める。
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  // destroy した（か、つなぎ直しを諦めて閉じた）。peer.destroy() は destroyed になる前に
  // "disconnected" を出すので、peer.destroyed だけでは閉じている途中を見分けられない。
  private isClosed = false;

  private constructor(id: string, peer: Peer, listener: PeerBrokerListener)
  {
    this.id = id;
    this.peer = peer;
    peer.on("connection", (connection) => {
      // PeerJS は相手が申し出た形式で接続を作る。raw 以外（binary など）は PeerJS が断片を
      // 上限なく溜めるので、受け取りの上限の検査に届く前にメモリが尽きる。open を待たずに閉じる。
      if(connection.serialization !== SERIALIZATION)
      {
        connection.close();
        return;
      }
      // つながりきる前から届いたものを受けておく。
      const channel = new PeerJsChannel(connection);
      connection.on("open", () => listener.onConnection(channel, fromPeerJsId(connection.peer)));
    });
    peer.on("error", (error) => {
      if(error.type === "peer-unavailable")
      {
        for(const fail of [...this.connecting])
        {
          fail(toError(error));
        }
        return;
      }
      listener.onError(toError(error));
    });
    // サーバーとの線だけが切れたときは、間を空けてつなぎ直す（端末どうしの接続はそのまま）。
    // つなぎ直しに失敗しても、PeerJS はまた "disconnected" を出すので、ここに戻ってくる。
    peer.on("disconnected", () => {
      if(this.isClosed || this.reconnectTimer != null)
      {
        return;
      }
      if(this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS)
      {
        this.destroy();
        listener.onError(new Error(SERVER_UNREACHABLE_MESSAGE));
        return;
      }
      const delay = Math.min(
        RECONNECT_FIRST_DELAY * 2 ** this.reconnectAttempts,
        RECONNECT_MAX_DELAY
      );
      this.reconnectAttempts++;
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if(!this.isClosed && peer.disconnected && !peer.destroyed)
        {
          peer.reconnect();
        }
      }, delay);
    });
    // 名乗り直せた。次に切れたら、また最初の待ちから始める。
    peer.on("open", () => {
      this.reconnectAttempts = 0;
      listener.onReconnect();
    });
    // PeerJS が自分で閉じたときも、待ちを残さない。
    peer.on("close", () => this.destroy());
  }

  // 閉じた。仲介サーバーとの線が戻らず、つなぎ直すのを諦めたときもこうなる。
  public get isDestroyed(): boolean
  {
    return this.isClosed;
  }

  // 新しい ID を作って、仲介サーバーに名乗る。名乗れたら戻る。
  // ID がたまたまほかで使われていれば、作り直して名乗り直す。
  public static async open(listener: PeerBrokerListener): Promise<PeerJsBroker>
  {
    for(let attempt = 1; ; attempt++)
    {
      const id = createPeerId();
      try
      {
        const peer = await openPeer(id);
        return new PeerJsBroker(id, peer, listener);
      }
      catch(error)
      {
        if(!isPeerError(error) || error.type !== "unavailable-id" || attempt >= MAX_OPEN_ATTEMPTS)
        {
          throw (isPeerError(error) ? toError(error) : error);
        }
      }
    }
  }

  // ID の相手につなぐ。つながったら戻る。
  public connect(peerId: string): Promise<PeerChannel>
  {
    return new Promise((resolve, reject) => {
      const connection = this.peer.connect(
        ID_PREFIX + peerId,
        { serialization: SERIALIZATION, reliable: true }
      );
      const channel = new PeerJsChannel(connection);
      const done = (): void => {
        clearTimeout(timer);
        this.connecting.delete(fail);
      };
      const fail = (error: Error): void => {
        done();
        channel.close();
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error("相手とつながりませんでした")), CONNECT_TIMEOUT);
      this.connecting.add(fail);
      connection.once("open", () => {
        done();
        resolve(channel);
      });
      connection.once("error", (error) => fail(toError(error)));
    });
  }

  public destroy(): void
  {
    this.isClosed = true;
    if(this.reconnectTimer != null)
    {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.peer.destroy();
  }
}

// 仲介サーバーに名乗る。失敗は PeerJS の失敗のまま返す（ID が使われているかを見分けるため）。
function openPeer(id: string): Promise<Peer>
{
  return new Promise((resolve, reject) => {
    const peer = new Peer(ID_PREFIX + id);
    const onError = (error: PeerError<string>): void => {
      peer.destroy();
      reject(error);
    };
    peer.once("error", onError);
    peer.once("open", () => {
      peer.off("error", onError);
      resolve(peer);
    });
  });
}

function isPeerError(error: unknown): error is PeerError<string>
{
  return error instanceof Error && typeof (error as { type?: unknown }).type === "string";
}

function fromPeerJsId(peerJsId: string): string
{
  return (peerJsId.startsWith(ID_PREFIX) ? peerJsId.slice(ID_PREFIX.length) : peerJsId);
}

// PeerJS の失敗を、画面にそのまま出せる言葉にする。
function toError(error: PeerError<string>): Error
{
  switch(error.type)
  {
    case "peer-unavailable":
      return new Error("相手が見つかりません。ID が違うか、相手が画面を閉じています");
    case "unavailable-id":
      return new Error("この ID はほかで使われています");
    case "browser-incompatible":
      return new Error("このブラウザは P2P に対応していません");
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
    case "disconnected":
      return new Error(SERVER_UNREACHABLE_MESSAGE);
    default:
      return new Error(`P2P で失敗しました（${error.type}：${error.message}）`);
  }
}
