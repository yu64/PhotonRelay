import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import * as Photon from "photon";
import { usePeerConnection } from "@/p2p/usePeerConnection";
import type { PeerState } from "@/p2p/usePeerConnection";
import { useReceived } from "@/received/ReceivedContext";

const PeerContext = createContext<PeerState | null>(null);

interface Props
{
  readonly children: ReactNode;
}

// P2P の接続は、アプリ全体で1つ。画面を切り替えても切れないよう、上のバーと同じ所で持つ。
// P2P で届いたファイルは、P2P の一覧に入れる（QR で受けたものとは分ける）。
export function PeerProvider({ children }: Props)
{
  const { add } = useReceived().peer;
  const listeners = [
    Photon.on(Photon.DataFormat.FILE, (file) => add(file.name, file.data)),
  ];
  const state = usePeerConnection(listeners);
  return <PeerContext value={state}>{children}</PeerContext>;
}

export function usePeer(): PeerState
{
  const state = useContext(PeerContext);
  if(state == null)
  {
    throw new Error("PeerProvider の外で使っている");
  }
  return state;
}
