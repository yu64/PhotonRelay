import type { ReactNode } from "react";

interface Props
{
  readonly children: ReactNode;
}

const STAGE_MESSAGE_CLASS = "flex h-full items-center justify-center rounded-lg bg-panel px-4"
  + " text-center text-sm text-sub";

// Stage いっぱいに出す、待ちや失敗の知らせ。
// 点線の枠は付けない（点線は DropZone だけ。置ける所と見分けるため）。
// ボタンは置かない。操作はいつも右の欄に置く。
export function StageMessage({ children }: Props)
{
  return <div className={STAGE_MESSAGE_CLASS}>{children}</div>;
}
