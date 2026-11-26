import type { ReactNode } from "react";

interface Props
{
  // 0〜1。
  readonly ratio: number;
  readonly left?: ReactNode;
  readonly right?: ReactNode;
}

export function ProgressBar({ ratio, left, right }: Props)
{
  const percent = Math.round(Math.min(Math.max(ratio, 0), 1) * 100);
  // 読み上げでは、下に出す左の文字（「3 / 10 枚」など）をそのまま名前にする。文字でなければ一般的な名前にする。
  const name = (typeof left === "string" ? left : "進み具合");
  return (
    <div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={name}
        className="h-1.5 overflow-hidden rounded-full bg-line"
      >
        <div
          className="h-full rounded-full bg-ok-strong"
          style={{ width: `${percent}%` }}
        />
      </div>
      {(left != null || right != null) && (
        <div className="mt-1.5 flex justify-between gap-3 text-xs text-sub">
          <span>{left}</span>
          <span>{right}</span>
        </div>
      )}
    </div>
  );
}
