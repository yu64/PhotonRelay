import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { useReceivedList } from "@/received/useReceivedList";
import type { ReceivedListState } from "@/received/useReceivedList";

// 受け取ったものの一覧。QR で受けたものと P2P で受けたものは、別の一覧にする。
// QR の一覧は受信画面に、P2P の一覧は P2P の画面に出す。
export interface ReceivedLists
{
  readonly qr: ReceivedListState;
  readonly peer: ReceivedListState;
}

const ReceivedContext = createContext<ReceivedLists | null>(null);

interface Props
{
  readonly children: ReactNode;
}

// 一覧はアプリ全体で持ち、画面を切り替えても消えないようにする。
// P2P で届いたものを、どの画面にいても失わないため。
export function ReceivedProvider({ children }: Props)
{
  const qr = useReceivedList();
  const peer = useReceivedList();
  return <ReceivedContext value={{ qr, peer }}>{children}</ReceivedContext>;
}

export function useReceived(): ReceivedLists
{
  const lists = useContext(ReceivedContext);
  if(lists == null)
  {
    throw new Error("ReceivedProvider の外で使っている");
  }
  return lists;
}
