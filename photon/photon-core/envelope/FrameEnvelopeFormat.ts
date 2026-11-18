import type { EnvelopeFormat } from "photon-core/EnvelopeFormat";

// フレームの封筒。LT 符号（LubyTransform）で分割し、1枚ずつ Letter のヘッダーと CRC で包む。
// completeCount は、作った断片を自分の復号器にかけて確かめた枚数にする。
// 中身の種類は、名前の crc32（4バイト）にして封書ごとのヘッダーに書く。
// 途中の状態は、集まった割合（0〜1）。
export const FrameEnvelopeFormat: EnvelopeFormat<number> = {
  split(_body, _dataType)
  {
    throw new Error("未実装");
  },
  createMerger()
  {
    throw new Error("未実装");
  },
};
