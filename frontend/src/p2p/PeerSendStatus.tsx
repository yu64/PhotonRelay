import { PeerProgressBar } from "@/p2p/PeerProgressBar";
import { PeerStatus } from "@/p2p/PeerStatus";
import type { PeerState } from "@/p2p/usePeerConnection";

interface Props
{
  readonly peer: PeerState;
}

// 受信画面で、QR で受け取ったものを P2P で送るときの状態。
// 送っている途中で切れると、接続の行は消えるが、失敗のわけはゲージ（「未接続」）の下に残す。送れなかったと分かるようにするため。
// 失敗のわけは、次につながるか送り直すと消える（usePeerConnection が消す。P2P の画面と同じ）。
export function PeerSendStatus({ peer }: Props)
{
  const isConnected = (peer.status === "CONNECTED");
  if(!isConnected && peer.error == null)
  {
    return null;
  }
  return (
    <div className="space-y-3">
      {isConnected && <PeerStatus peerName={peer.peerName} />}
      {/* 「接続済み」は上の行で分かるので、送り始めるまでゲージは出さない。 */}
      {/* P2P で受け取ったものは P2P の画面に出すので、ここでは送る側だけを見せる。 */}
      {(peer.progress?.direction === "SEND" || peer.error != null) && (
        <PeerProgressBar peer={peer} />
      )}
    </div>
  );
}
