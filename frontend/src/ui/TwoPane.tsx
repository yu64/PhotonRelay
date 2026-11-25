import type { ReactNode } from "react";

interface Props
{
  readonly primary: ReactNode;
  readonly secondary: ReactNode;
}

// どの画面も、左に主役（2次元コード・カメラ）、右に設定と状態・履歴を置く。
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
