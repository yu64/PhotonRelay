// 送る速さの選択肢。1回に並べる枚数と、切り替える間隔（ミリ秒）の組。
// 値は仮のもの。本物のカメラで試して決め直す。
export interface SendSpeed
{
  readonly label: string;
  readonly sheetSize: number;
  readonly interval: number;
}

export type SendSpeedKey = "SLOW" | "NORMAL" | "FAST";

export const SEND_SPEED: Readonly<Record<SendSpeedKey, SendSpeed>> = {
  SLOW: { label: "低速（安定）", sheetSize: 1, interval: 250 },
  NORMAL: { label: "標準", sheetSize: 4, interval: 200 },
  FAST: { label: "高速", sheetSize: 9, interval: 100 },
};
