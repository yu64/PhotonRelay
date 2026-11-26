// photon-p2p の入り口。import * as PhotonP2p from "photon-p2p" で使う。
// 2次元コードの部品も React も知らない。送る値の形は photon-core の DataFormat を使う。
export type { PeerChannel, PeerChannelListener } from "photon-p2p/PeerChannel";
export { PeerTransfer, MAX_PEER_BODY_SIZE } from "photon-p2p/PeerTransfer";
export type { PeerHello, PeerProgress, PeerTransferListener } from "photon-p2p/PeerTransfer";
export { createPeerId, toPeerId } from "photon-p2p/PeerId";
export { PeerJsBroker } from "photon-p2p/PeerJsBroker";
export type { PeerBrokerListener } from "photon-p2p/PeerJsBroker";
export {
  PeerLinkEnvelopeFormat,
  PEER_LINK_TYPE,
  createPeerLinkFormat,
} from "photon-p2p/PeerLinkEnvelopeFormat";
