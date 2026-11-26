import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { PRESSABLE_CLASS } from "@/ui/style";
import { PeerProvider } from "@/p2p/PeerContext";
import { ReceivedProvider } from "@/received/ReceivedContext";

export const Route = createRootRoute({
  component: RootLayout,
});

// 上のバーに並べる画面。Python版の手順の画面（/python/manual）でも、Python版のタブを選んだままにする。
const TABS = [
  { to: "/send", label: "QRで送信" },
  { to: "/receive", label: "QRで受信" },
  { to: "/p2p", label: "P2Pで転送" },
  { to: "/python", label: "Python版" },
] as const;

// 選んでいないタブ。地の上に置く押せるものと同じ反応にする（Link は disabled を持たないので enabled: を付けない）。
const INACTIVE_TAB_CLASS = "text-sub hover:bg-line/50 hover:text-ink active:bg-line";

// 上部のバーはどの画面でも同じ。
// 受け取ったものの一覧（QR と P2P で別）と P2P の接続はここで持ち、画面を切り替えても消えない・切れないようにする。
// 幅が狭いときは2段にし、1段目にアプリ名、2段目にタブを均等に並べる。
function RootLayout()
{
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-panel">
        <nav
          className={"mx-auto grid max-w-5xl grid-cols-[1fr_auto] items-center gap-x-1 gap-y-2"
            + " px-4 py-2.5 sm:flex"}
        >
          <span className="text-[15px] font-medium sm:mr-3">PhotonRelay</span>
          <div className="col-span-2 row-start-2 grid grid-cols-4 gap-1 sm:flex">
            {TABS.map((tab) => (
              <Link
                key={tab.to}
                to={tab.to}
                className={"rounded-md px-2 py-1.5 text-center text-sm whitespace-nowrap sm:px-3"
                  + ` ${PRESSABLE_CLASS}`}
                activeProps={{ className: "bg-accent-soft text-accent" }}
                inactiveProps={{ className: INACTIVE_TAB_CLASS }}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <ReceivedProvider>
          <PeerProvider>
            <Outlet />
          </PeerProvider>
        </ReceivedProvider>
      </main>
    </div>
  );
}
