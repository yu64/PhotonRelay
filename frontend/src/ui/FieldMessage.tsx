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
// 中身が変わったら読み上げる。失敗はすぐに、案内は読み上げの切れ目で。
export function FieldMessage({ tone, children }: Props)
{
  return (
    <p
      role={(tone === "ng" ? "alert" : undefined)}
      aria-live={(tone === "sub" ? "polite" : undefined)}
      className={`mt-1.5 text-xs ${TONE_CLASS[tone]}`}
    >
      {children}
    </p>
  );
}
