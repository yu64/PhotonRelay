import type { ReactNode } from "react";
import { buttonClass } from "@/ui/style";

interface Props
{
  readonly isRunning: boolean;
  readonly startLabel: string;
  readonly stopLabel: string;
  // 始められるか。止めるほうはいつも押せる。
  readonly canStart?: boolean;
  readonly onToggle: () => void;
  // 横に並べるボタン（全画面など）。
  readonly children?: ReactNode;
}

// 始める・止めるのボタン。どの画面も同じ位置で入れ替え、押す場所を変えない。
// 止まっているときは主ボタン（塗り）、動いているときは枠線にする。
export function RunControls(
  { isRunning, startLabel, stopLabel, canStart = true, onToggle, children }: Props
)
{
  return (
    <div className="flex gap-2">
      <button
        type="button"
        disabled={!isRunning && !canStart}
        className={`flex-1 ${buttonClass((isRunning ? "secondary" : "primary"), true)}`}
        onClick={onToggle}
      >
        {(isRunning ? stopLabel : startLabel)}
      </button>
      {children}
    </div>
  );
}
