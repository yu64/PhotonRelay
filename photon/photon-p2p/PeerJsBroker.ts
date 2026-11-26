import { Peer } from "peerjs";
import type { PeerError } from "peerjs";
import type { PeerChannel } from "photon-p2p/PeerChannel";
import { createPeerId } from "photon-p2p/PeerId";
import { PeerJsChannel } from "photon-p2p/PeerJsChannel";

// 仲介サーバーでは、ほかのアプリの ID とぶつからないよう、この前置きを付けて名乗る。
// 画面に出す ID には付けない。
const ID_PREFIX = "photonrelay-";

// 相手につなぎに行って、これだけ待ってもつながらなければ諦める。
const CONNECT_TIMEOUT = 20_000;

// ID がほかで使われていたときに、作り直して名乗る回数の上限。
const MAX_OPEN_ATTEMPTS = 3;

export interface PeerBrokerListener
{
  // 相手からつないできた。要らなければ channel.close() する。
  onConnection(channel: PeerChannel, peerId: string): void;
  // 仲介サーバーとのあいだの失敗。この broker はもう使えない。
  onError(error: Error): void;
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

  private constructor(id: string, peer: Peer, listener: PeerBrokerListener)
  {
    this.id = id;
    this.peer = peer;
    peer.on("connection", (connection) => {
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
    // サーバーとの線だけが切れたときは、つなぎ直す（端末どうしの接続はそのまま）。
    peer.on("disconnected", () => {
      if(!peer.destroyed)
      {
        peer.reconnect();
      }
    });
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
        { serialization: "raw", reliable: true }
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
      return new Error("仲介サーバーにつながりません。インターネットにつながっているか確かめてください");
    default:
      return new Error(`P2P で失敗しました（${error.type}：${error.message}）`);
  }
}
