import { useRef, useState } from "react";
import { toReceivedKind } from "@/received/Received";
import type { Received } from "@/received/Received";
import { toSha256Hex } from "@/util/HashUtil";

export interface ReceivedListState
{
  // 上が最新。
  readonly items: readonly Received[];
  readonly add: (name: string, data: Uint8Array<ArrayBuffer>) => void;
}

// 受け取ったものの一覧。QR でも P2P でも同じものを使う。ページを閉じると消える（メモリだけに置く）。
// 同じ名前・同じ中身なら並べ直さない。
// QR では、受信を動かし直すと、まだ映っている送信がもう一度揃うため（useReader を参照）。
export function useReceivedList(): ReceivedListState
{
  const [items, setItems] = useState<readonly Received[]>([]);
  const nextId = useRef(0);
  const add = (name: string, data: Uint8Array<ArrayBuffer>): void => {
    const receivedAt = new Date();
    void toSha256Hex(data).then((sha256) => {
      setItems((previous) => {
        if(previous.some((item) => item.name === name && item.sha256 === sha256))
        {
          return previous;
        }
        const id = nextId.current++;
        const kind = toReceivedKind(name, data);
        return [{ id, kind, name, data, sha256, receivedAt }, ...previous];
      });
    });
  };
  return { items, add };
}
