import type { PeerState } from "@/p2p/usePeerConnection";

// P2P の状態を言葉にする所はここだけ。画面ごとに言い方がずれないようにするため。
// 待っているあいだは「〜しています…」、失敗は「〜できませんでした」の形にそろえる。

// 仲介サーバーにつなぐのを待っているときの言葉。
const STARTING_LABEL = "仲介サーバーにつないでいます…";
// 仲介サーバーにつながらなかったときの言葉。
const FAILED_LABEL = "仲介サーバーにつながりませんでした";

// ゲージの左に出す言葉。送り受けしているときは、進み具合を % で出す。
export function toPeerLabel(peer: PeerState): string
{
  switch(peer.status)
  {
    case "IDLE":
    case "READY":
      return "未接続";
    case "STARTING":
      return STARTING_LABEL;
    case "FAILED":
      return FAILED_LABEL;
    case "CONNECTING":
      return "接続しています…";
    case "CONNECTED":
      break;
  }
  const current = peer.progress;
  if(current == null)
  {
    return "接続済み";
  }
  const isSend = (current.direction === "SEND");
  const ratio = toPeerRatio(peer);
  if(ratio >= 1)
  {
    return (isSend ? "送信しました" : "受信しました");
  }
  return `${(isSend ? "送信中" : "受信中")}　${Math.round(ratio * 100)}%`;
}

// 接続のボタンの言葉。仲介サーバーにつながらなかったときは、つなぎ直すボタンになる。
export function toConnectLabel(peer: PeerState): string
{
  switch(peer.status)
  {
    case "STARTING":
      return STARTING_LABEL;
    case "FAILED":
      return "仲介サーバーにつなぎ直す";
    case "CONNECTING":
      return "接続しています…";
    case "IDLE":
    case "READY":
    case "CONNECTED":
      return "接続";
  }
}

// 自分の ID がまだ無いあいだ、QR の代わりに出す言葉。
export function toStageLabel(peer: PeerState): string
{
  return (peer.status === "FAILED" ? FAILED_LABEL : STARTING_LABEL);
}

// ゲージの割合。送り受けしたバイト数（名前の分も入る）の割合にする。
export function toPeerRatio(peer: PeerState): number
{
  const progress = peer.progress?.progress;
  if(progress == null)
  {
    return 0;
  }
  return (progress.total === 0 ? 1 : progress.done / progress.total);
}
