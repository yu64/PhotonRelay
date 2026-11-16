import type { ReactNode } from "react";

type Props = {
  ratio: number;
  left?: ReactNode;
  right?: ReactNode;
};

export function ProgressBar({ ratio, left, right }: Props)
{
  return (
    <div className="mt-3">
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-ok-strong"
          style={{ width: `${Math.round(ratio * 100)}%` }}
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
