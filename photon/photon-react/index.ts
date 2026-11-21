// photon-react の入り口。import * as PhotonReact from "photon-react" で使う。
// 2次元コードの部品は知らない（CodeFormat は引数で受け取る）。
export { useSender } from "photon-react/useSender";
export type { SenderState } from "photon-react/useSender";
export { useReader } from "photon-react/useReader";
export type { ReaderState } from "photon-react/useReader";
export { on } from "photon-react/on";
export type { ReadListener } from "photon-react/on";
