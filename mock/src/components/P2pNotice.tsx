import { IconPlugConnected } from "@tabler/icons-react";
import { peerId, peerLabel } from "../mockData";
import { buttonClass } from "../ui";

type Props = {
  kind: "offer" | "peer" | "connected";
};

// 「QRで受信」で P2P の接続情報を読んだときのカード。受信履歴とは別に、P2P の状態の行の位置に出す。
// offer はサーバーを使わない申し込み（押すと応答側の P2P 画面へ）、peer は相手のID（押すと仲介サーバー経由で接続）、
// connected は自分の申し込みへの応答を読んで接続したこと。
// どちらも用済みになったら消える（履歴には残さない）。
export function P2pNotice({ kind }: Props)
{
  if(kind === "connected")
  {
    return (
      <div className="rounded-lg border border-ok/40 bg-ok-soft p-3 text-sm">
        <p className="flex items-center gap-1.5 font-medium text-ok">
          <IconPlugConnected size={16} />
          {peerLabel}とP2Pで接続しました
        </p>
        <p className="mt-1 text-xs text-sub">受信したファイルは、ここからP2Pで送れます。</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-accent/40 bg-accent-soft p-3 text-sm">
      <p className="flex items-center gap-1.5 font-medium text-accent">
        <IconPlugConnected size={16} />
        P2P接続の申し込み
      </p>
      <p className="my-2 text-xs text-sub">
        {(kind === "peer"
          ? `ID ${peerId} の相手と、仲介サーバーを通して接続します。`
          : "押すと「P2Pで転送」に移り、相手に読み取ってもらう接続用のQRが出ます。")}
      </p>
      <a
        href={(kind === "peer" ? "#/p2p?s=connected" : "#/p2p?m=direct&role=answer")}
        className={buttonClass("secondary")}
      >
        この相手と接続
      </a>
    </div>
  );
}
