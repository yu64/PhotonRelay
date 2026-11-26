import type { PeerState } from "@/p2p/usePeerConnection";
import { FieldMessage } from "@/ui/FieldMessage";
import { ProgressBar } from "@/ui/ProgressBar";
import { formatSize } from "@/util/FileUtil";

interface Props
{
  readonly peer: PeerState;
}

// P2P の進み具合と、最後の失敗。P2P の画面でも受信画面でも同じものを出す。
export function PeerProgressBar({ peer }: Props)
{
  return (
    <div>
      <ProgressBar
        ratio={toRatio(peer)}
        left={toLabel(peer)}
        right={toSizeLabel(peer)}
      />
      {peer.error != null && (
        <FieldMessage tone="ng">{peer.error.message}</FieldMessage>
      )}
    </div>
  );
}

function toRatio(peer: PeerState): number
{
  const progress = peer.progress?.progress;
  if(progress == null)
  {
    return 0;
  }
  return (progress.total === 0 ? 1 : progress.done / progress.total);
}

function toLabel(peer: PeerState): string
{
  switch(peer.status)
  {
    case "STARTING":
      return "仲介サーバーにつないでいます";
    case "READY":
      return "未接続";
    case "CONNECTING":
      return "接続しています";
    case "CONNECTED":
      break;
  }
  const current = peer.progress;
  if(current == null)
  {
    return "接続済み";
  }
  const { done, total, label } = current.progress;
  const isDone = (done >= total);
  const verb = (
    current.direction === "SEND"
      ? (isDone ? "送信しました" : "送信中")
      : (isDone ? "受信しました" : "受信中")
  );
  return `${verb}　${label}`;
}

function toSizeLabel(peer: PeerState): string | undefined
{
  const progress = peer.progress?.progress;
  if(progress == null)
  {
    return undefined;
  }
  return `${formatSize(progress.done)} / ${formatSize(progress.total)}`;
}
