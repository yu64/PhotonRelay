import type { EnvelopeFormat, MergeResult, SplitResult } from "photon-core/EnvelopeFormat";

// URL の封筒。<baseUrl>#<dataType>/<本体> の形にして、Photon 以外のカメラで読んでもアプリが開くようにする。
// 1枚で必ず戻せるので completeCount は 1、途中の状態は無い。
// baseUrl で始まらない URL は自分の封筒ではないので skip にする。
export class UrlEnvelopeFormat implements EnvelopeFormat<null>
{
  readonly baseUrl: string;

  constructor(baseUrl: string)
  {
    this.baseUrl = baseUrl;
  }

  split(_body: Uint8Array, _dataType: string): SplitResult
  {
    throw new Error("未実装");
  }

  createMerger(): ((part: Uint8Array) => MergeResult<null>)
  {
    throw new Error("未実装");
  }
}
