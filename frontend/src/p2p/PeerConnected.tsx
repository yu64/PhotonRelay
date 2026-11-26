interface Props
{
  readonly peerName: string | null;
}

// P2P でつながっていることを示す1行。相手は ID ではなく端末の種類で示す。
// 切断は P2P の画面の［切断］で行うので、ここには置かない。
export function PeerConnected({ peerName }: Props)
{
  return (
    <p className="flex items-center gap-2 text-sm text-sub">
      <span className="inline-block size-2 rounded-full bg-ok-strong" />
      <span>P2P：{peerName ?? "相手"}と接続済み</span>
    </p>
  );
}
