import { toPeerLabel, toPeerRatio } from "@/p2p/PeerLabel";
import type { PeerState } from "@/p2p/usePeerConnection";
import { FieldMessage } from "@/ui/FieldMessage";
import { ProgressBar } from "@/ui/ProgressBar";

interface Props
{
  readonly peer: PeerState;
}

// P2P の進み具合と、最後の失敗。P2P の画面でも受信画面でも同じものを出す。
// 右には送り受けしているものの名前を出す。バイト数は名前の分も入り、ファイルの大きさと合わないため。
export function PeerProgressBar({ peer }: Props)
{
  return (
    <div>
      <ProgressBar
        ratio={toPeerRatio(peer)}
        left={toPeerLabel(peer)}
        right={peer.progress?.progress.label}
      />
      {peer.error != null && (
        <FieldMessage tone="ng">{peer.error.message}</FieldMessage>
      )}
    </div>
  );
}
