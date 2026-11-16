import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { DebugMenu } from "../components/DebugMenu";

export const Route = createRootRoute({
  component: RootLayout,
});

// スクリーンショット撮影時は、撮影側が window.__mockNoDebug を立ててデバッグ用ボタンを隠す。
// （URL のクエリで渡すと、ハッシュ側の状態パラメータが読まれなくなるため使わない。）
const hideDebug = ("__mockNoDebug" in window);

const tabs = [
  { to: "/send", label: "QRで送信" },
  { to: "/receive", label: "QRで受信" },
  { to: "/p2p", label: "P2Pで転送" },
] as const;

// 上部のバーはどの画面でも同じ。Python版は右端に離して別枠と分かるようにする。
// 幅が狭いときは2段にし、1段目にアプリ名と Python版、2段目に3つのタブを均等に並べる。
function RootLayout()
{
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-panel">
        <nav className="mx-auto grid max-w-5xl grid-cols-[1fr_auto] items-center gap-x-1 gap-y-2 px-4 py-2.5 sm:flex">
          <span className="text-[15px] font-medium sm:mr-3">PhotonRelay</span>
          <div className="col-span-2 row-start-2 grid grid-cols-3 gap-1 sm:flex">
            {tabs.map((t) => (
              <Link
                key={t.to}
                to={t.to}
                className="rounded-md px-2 py-1.5 text-center text-sm whitespace-nowrap text-sub sm:px-3"
                activeProps={{ className: "bg-accent-soft text-accent" }}
              >
                {t.label}
              </Link>
            ))}
          </div>
          <span className="hidden flex-1 sm:block" />
          <Link
            to="/python"
            className="rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap text-sub sm:px-3"
            activeProps={{ className: "bg-accent-soft text-accent" }}
          >
            Python版
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
      {!hideDebug && <DebugMenu />}
    </div>
  );
}
