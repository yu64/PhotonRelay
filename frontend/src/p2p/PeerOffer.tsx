import { IconPlugConnected } from "@tabler/icons-react";
import { toConnectLabel } from "@/p2p/PeerLabel";
import type { PeerState } from "@/p2p/usePeerConnection";
import { FieldMessage } from "@/ui/FieldMessage";
import { buttonClass } from "@/ui/style";

interface Props
{
  // 読み取った接続用のリンクの、相手の ID。
  readonly peerId: string;
  readonly peer: PeerState;
}

// 受信画面で P2P の接続用のリンクを読んだときのカード。受信したものの一覧には並べない（すぐ用済みになるため）。
// 押すと、この画面のまま仲介サーバーを通してつなぐ。つながったら消える。
// 仲介サーバーにまだつないでいなくても押せる（押したときにつなぐ）。
// つながらなかったら、押せばつなぎ直す。
// つないでいる途中は、重ねて押せないようにする。
export function PeerOffer({ peerId, peer }: Props)
{
  const canConnect = (
    peer.status === "IDLE" || peer.status === "READY" || peer.status === "FAILED"
  );
  return (
    <div className="rounded-lg border border-accent/40 bg-accent-soft p-3 text-sm">
      <p className="flex items-center gap-1.5 font-medium text-accent">
        <IconPlugConnected size={16} />
        P2P接続の申し込み
      </p>
      <p className="my-2 text-xs text-sub">
        ID {peerId} の相手と、仲介サーバーを通して接続します。受信したものを、ここからP2Pで送れるようになります。
      </p>
      <button
        type="button"
        disabled={!canConnect}
        className={buttonClass("secondary")}
        onClick={() => peer.connect(peerId)}
      >
        {toConnectLabel(peer)}
      </button>
      {peer.error != null && (
        <FieldMessage tone="ng">{peer.error.message}</FieldMessage>
      )}
    </div>
  );
}
