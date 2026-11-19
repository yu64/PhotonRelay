import type { CodeFormat, DataFormat, SvgImage } from "photon-core";

export interface SenderState
{
  // 今出している分。content が null か停止中なら空。
  readonly sheet: readonly SvgImage[];
}

// photon-core の createCodes で作った絵を、interval ごとに sheetSize 枚ずつ切り替えて出す。
// 作り直すと送信が別のもの（session_id が変わる）になり、受信側の集めかけが無駄になる。createCodes は content・dataFormat・codeFormat のどれかが変わったときだけ呼ぶ。
export function useSender<TContent, TProgress>(
  _content: TContent | null,
  _dataFormat: DataFormat<TContent, TProgress>,
  _options: {
    readonly codeFormat: CodeFormat;
    readonly sheetSize: number;
    readonly interval: number;
    readonly isRunning: boolean;
  }
): SenderState
{
  throw new Error("未実装");
}
