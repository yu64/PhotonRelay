import type { ReactNode } from "react";

// ng は失敗、sub は案内。
export type FieldMessageTone = "ng" | "sub";

interface Props
{
  readonly tone: FieldMessageTone;
  readonly children: ReactNode;
}

const TONE_CLASS: Readonly<Record<FieldMessageTone, string>> = {
  ng: "text-ng",
  sub: "text-sub",
};

// ゲージや入力欄・ボタンのすぐ下に出す1行。失敗はここに出し、どこで起きたかを分かるようにする。
export function FieldMessage({ tone, children }: Props)
{
  return <p className={`mt-1.5 text-xs ${TONE_CLASS[tone]}`}>{children}</p>;
}
