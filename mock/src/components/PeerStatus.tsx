import { peerLabel } from "../mockData";

// P2P の接続中を示す1行。接続相手は ID ではなく端末の種類で示す（ID は接続時にしか意味を持たない）。
// 切断は P2P 画面の開始・停止ボタンで行うので、ここには置かない。
export function PeerStatus()
{
  return (
    <p className="flex items-center gap-2 text-sm text-sub">
      <span className="inline-block size-2 rounded-full bg-ok-strong" />
      <span>P2P：{peerLabel}と接続済み</span>
    </p>
  );
}
