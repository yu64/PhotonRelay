import * as Photon from "photon";
import type { EnvelopeFormat, MergeResult, SplitResult } from "photon";

// 接続用のリンクで運ぶ中身の種類。リンクには種類を書けないので、この封筒はこの種類だけを運ぶ。
export const PEER_LINK_TYPE = "photon.peer-link";

// P2P の接続用のリンクの封筒。本体は相手の ID の文字で、<linkBase><ID> の URL にする。
// この画面の URL の形（…#/p2p?peer=ID）で決まるので、photon ではなくアプリに置く。
// linkBase は、その ID を入れて P2P の画面を開くリンクの前の部分（…#/p2p?peer= など）。
// スマホの標準カメラで読めば画面が開き、PhotonRelay の受信で読めば申し込みとして受け取れる。
// 読むときは linkBase では見分けない。相手は別の住所（LAN の IP など）で開いていることがあるため。
// http(s) の URL で、peer= に ID の形の値があれば読む。
// 1枚で必ず戻せるので completeCount は 1、途中の状態は無い。一度読んだ ID は二度目から読まない。
export class PeerLinkEnvelopeFormat implements EnvelopeFormat<null>
{
  public readonly linkBase: string;

  public constructor(linkBase: string)
  {
    this.linkBase = linkBase;
  }

  public split(body: Uint8Array, dataType: string): SplitResult
  {
    if(dataType !== PEER_LINK_TYPE)
    {
      throw new Error(`接続用のリンクの封筒は ${PEER_LINK_TYPE} だけを運ぶ（${dataType} が来た）`);
    }
    const peerId = Photon.toPeerId(new TextDecoder().decode(body));
    if(peerId == null)
    {
      throw new Error("本体が ID の形になっていない");
    }
    const part = new TextEncoder().encode(`${this.linkBase}${peerId}`);
    return { parts: repeat(part), completeCount: 1 };
  }

  public createMerger(
    dataTypes: readonly string[]
  ): (part: Uint8Array) => MergeResult<null>
  {
    // 同じ2次元コードは映っている間ずっと読めるので、一度読んだ ID は覚えておく。
    const finished = new Set<string>();
    return (part) => {
      if(!dataTypes.includes(PEER_LINK_TYPE))
      {
        return { type: "skip" };
      }
      const peerId = tryParse(part);
      if(peerId == null || finished.has(peerId))
      {
        return { type: "skip" };
      }
      finished.add(peerId);
      return { type: "finish", dataType: PEER_LINK_TYPE, body: new TextEncoder().encode(peerId) };
    };
  }
}

// 接続用のリンクの形式。本体は ID の文字。
export function createPeerLinkFormat(linkBase: string): Photon.TextDataFormat<null>
{
  return new Photon.TextDataFormat(PEER_LINK_TYPE, new PeerLinkEnvelopeFormat(linkBase));
}

// http(s) の URL で、peer= に ID の形の値があれば、その ID。
function tryParse(part: Uint8Array): string | null
{
  let text: string;
  try
  {
    text = new TextDecoder("utf-8", { fatal: true }).decode(part);
  }
  catch
  {
    return null;
  }
  if(!/^https?:\/\/\S*[?&]peer=/.test(text))
  {
    return null;
  }
  return Photon.toPeerId(text);
}

// 同じものを終わりなく。
function* repeat(part: Uint8Array): Generator<Uint8Array, never, undefined>
{
  for(;;)
  {
    yield part;
  }
}
