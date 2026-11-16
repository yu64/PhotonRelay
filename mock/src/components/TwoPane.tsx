import type { ReactNode } from "react";

type Props = {
  primary: ReactNode;
  secondary: ReactNode;
};

// どの画面も、左に主役（QR・カメラ・接続操作）、右に入力と状態・履歴を置く。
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
