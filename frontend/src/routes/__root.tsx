import { Link, Outlet, createRootRoute } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: RootLayout,
});

// 上のバーに並べる画面。Python版は、作ったら足す。
const TABS = [
  { to: "/send", label: "QRで送信" },
  { to: "/receive", label: "QRで受信" },
  { to: "/p2p", label: "P2Pで転送" },
] as const;

// 上部のバーはどの画面でも同じ。
// 幅が狭いときは2段にし、1段目にアプリ名、2段目にタブを均等に並べる。
function RootLayout()
{
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-panel">
        <nav className="mx-auto grid max-w-5xl grid-cols-[1fr_auto] items-center gap-x-1 gap-y-2 px-4 py-2.5 sm:flex">
          <span className="text-[15px] font-medium sm:mr-3">PhotonRelay</span>
          <div className="col-span-2 row-start-2 grid grid-cols-3 gap-1 sm:flex">
            {TABS.map((tab) => (
              <Link
                key={tab.to}
                to={tab.to}
                className="rounded-md px-2 py-1.5 text-center text-sm whitespace-nowrap text-sub sm:px-3"
                activeProps={{ className: "bg-accent-soft text-accent" }}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
