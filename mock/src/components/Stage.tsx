import type { ReactNode } from "react";

type Props = {
  aspect: "square" | "camera";
  children: ReactNode;
};

// 左の表示欄。中身（ファイル置き場・QR・カメラ）が入れ替わっても大きさを変えない。
// 大きさが変わると、下や右にある操作ボタンの位置がずれるため。
export function Stage({ aspect, children }: Props)
{
  return (
    <div className={(aspect === "square" ? "aspect-square overflow-hidden rounded-lg" : "aspect-[4/3] overflow-hidden rounded-lg")}>
      {children}
    </div>
  );
}
