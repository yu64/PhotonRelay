import { IconMaximize } from "@tabler/icons-react";
import { buttonClass } from "../ui";

type Props = {
  running: boolean;
  startLabel: string;
  stopLabel: string;
  href: string;
  canStart?: boolean;
  fullscreen?: boolean;
};

// 開始と停止のボタン。どちらも同じ位置・同じ高さで入れ替わる。
// fullscreen を付けると横に全画面ボタンを置く（動作中だけ押せる）。
// モックなので、押すと href（状態を表す URL）へ移るだけ。
export function RunControls({ running, startLabel, stopLabel, href, canStart = true, fullscreen = false }: Props)
{
  const enabled = (running || canStart);
  return (
    <div className="flex gap-2">
      <a
        href={(enabled ? href : undefined)}
        aria-disabled={!enabled}
        className={`flex-1 ${buttonClass((running ? "secondary" : "primary"), true)}`}
      >
        {(running ? stopLabel : startLabel)}
      </a>
      {fullscreen && (
        <button
          type="button"
          disabled={!running}
          className={buttonClass("secondary")}
        >
          <IconMaximize size={16} />
          全画面
        </button>
      )}
    </div>
  );
}
