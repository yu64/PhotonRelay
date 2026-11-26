import type { ReactNode } from "react";

interface Props
{
  readonly primary: ReactNode;
  readonly secondary: ReactNode;
}

// どの画面も、左に主役（2次元コード・カメラ）、右に設定と状態・履歴を置く。
// 左はいつも Stage（大きさ固定）。
// 右は 設定 → RunControls → ゲージとその下の FieldMessage → 状態の行・カード → 一覧 の順。
// 失敗はゲージ（無ければ RunControls）の下の FieldMessage に出す。
// 幅が狭いときは左を上、右を下に積む。
export function TwoPane({ primary, secondary }: Props)
{
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="min-w-0">{primary}</section>
      <section className="min-w-0">{secondary}</section>
    </div>
  );
}
