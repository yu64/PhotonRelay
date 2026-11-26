import { createPeerLinkFormat } from "@/p2p/PeerLinkEnvelopeFormat";

// 自分の ID を入れて P2P の画面を開くリンクの前の部分。いま開いている住所のリンクにする。
const PEER_LINK_BASE = `${location.origin}${location.pathname}#/p2p?peer=`;

// 接続用のリンクの形式。QR に描くのも、受信画面で読むのもこれ（ほかの住所で開いた画面のリンクも読める）。
export const PEER_LINK_FORMAT = createPeerLinkFormat(PEER_LINK_BASE);

// 文字で渡すときのリンク。QR の中身と同じ。
export function toPeerLink(peerId: string): string
{
  return `${PEER_LINK_BASE}${peerId}`;
}
