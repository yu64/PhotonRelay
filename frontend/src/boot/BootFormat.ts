import * as Photon from "photon";
import { IndexedEnvelopeFormat } from "@/boot/IndexedEnvelopeFormat";

// stage-1 の本体の種類。番号付きの封筒は種類を書けないので、封筒にも同じものを渡す。
const BOOT_TYPE = "photon.boot";

// 隔離PCに最初に入れる stage-1 の本体（zip）を送る形式。
// 手で打つ stage-0 が標準ライブラリだけで戻せるよう、番号付きの封筒にそのまま入れる（設計書 §8）。
export const BOOT_FORMAT = new Photon.BytesDataFormat(
  BOOT_TYPE,
  new IndexedEnvelopeFormat(BOOT_TYPE)
);
