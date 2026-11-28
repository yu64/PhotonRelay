import { FrameEnvelopeFormat } from "photon-core/envelope/FrameEnvelopeFormat";

// 本体のバイト列を、2次元コード1枚ずつの中身に分け、また集めて戻す封筒。
// 自分の封筒かどうかを見分ける目印を持つ。
// 封筒そのものは状態を持たず、組み立ての状態は merger の中に閉じる。
// 中身の種類（DataFormat の type）も封筒に書く。どう書くかは封筒が決める。
export interface EnvelopeFormat<TProgress>
{
  split(body: Uint8Array, dataType: string): SplitResult;
  // dataTypes は受け取りたい中身の種類。それ以外の種類のものは skip する。
  createMerger(
    dataTypes: readonly string[]
  ): (part: Uint8Array) => MergeResult<TProgress>;
}

export interface SplitResult
{
  // 封筒に入れた断片。終わりなく出てくる。
  readonly parts: IteratorObject<Uint8Array>;
  // 先頭からこの枚数が全部届けば、必ず戻せる。
  // 封筒によっては（FRAME など）、読んだときに初めて数える。
  readonly completeCount: number;
}

export type MergeResult<TProgress> = (
  | {
    readonly type: "finish";
    readonly dataType: string;
    readonly body: Uint8Array;
  }
  | {
    readonly type: "reading";
    readonly dataType: string;
    readonly progress: TProgress;
  }
  // 新しく読むものが無い。
  // 自分の封筒でない、受け取らない種類、壊れている、
  // もう読んだ（捨てた送信も含む）、のどれか。
  | {
    readonly type: "skip";
  }
);

// 用意している封筒。
// 型の EnvelopeFormat と同じ名前で、Photon.EnvelopeFormat.FRAME のように使う。
export const EnvelopeFormat = {
  // 1通に 256 バイト。
  // LT の DEFAULT_BLOCK_SIZE とは別に、この封筒の決まりとして持つ。
  FRAME: new FrameEnvelopeFormat(256),
} as const;
