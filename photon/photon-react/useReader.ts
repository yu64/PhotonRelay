import type { RefObject } from "react";
import type { CodeFormat, DataFormat, Point } from "photon-core";
import type { ReadHandler } from "photon-react/on";

export interface ReaderState
{
  // 直前のコマで読めた位置。緑の枠を描く。
  readonly boxes: readonly (readonly Point[])[];
  // 渡した形式の、組み立て途中の状態。形式の封筒と type の組で引く。途中のものが無ければ null。
  getProgress<TProgress>(format: DataFormat<unknown, TProgress>): TProgress | null;
}

// 動いている間、映像の1コマごとに読めた中身を全部の封筒の merger に渡し、揃ったら、その封筒を使い種類（dataType）が合うハンドラを呼ぶ。
// 同じ種類を設定の違う封筒に入れた形式を両方渡せば、どちらの設定で送られても読める（封筒が違えば別のハンドラ）。
// merger は封筒ごとに1つ（同じ封筒を使う形式どうしで共有する）。作り直すのは、isRunning が切り替わったときか、封筒そのものか受け取る種類（handlers の format の type）が変わったときだけ。
// 進み具合は、reading を出した封筒とその dataType の組で形式に結び付ける。
export function useReader(
  _videoRef: RefObject<HTMLVideoElement | null>,
  _handlers: readonly ReadHandler[],
  _options: {
    readonly codeFormat: CodeFormat;
    readonly isRunning: boolean;
  }
): ReaderState
{
  throw new Error("未実装");
}
