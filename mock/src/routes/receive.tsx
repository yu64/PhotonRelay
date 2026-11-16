import { createFileRoute } from "@tanstack/react-router";
import { CameraPicker } from "../components/CameraPicker";
import { CameraView } from "../components/CameraView";
import { FileList } from "../components/FileList";
import { P2pNotice } from "../components/P2pNotice";
import { PeerStatus } from "../components/PeerStatus";
import { ProgressBar } from "../components/ProgressBar";
import { RunControls } from "../components/RunControls";
import { Segmented } from "../components/Segmented";
import { TwoPane } from "../components/TwoPane";
import { cameras, qrHistory } from "../mockData";
import { labelClass } from "../ui";

type ReceiveState = "idle" | "reading";

type Search = {
  s?: ReceiveState;
  p2p?: boolean;
  cam?: "open";
  ev?: "offer" | "peer" | "connected";
};

export const Route = createFileRoute("/receive")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    s: (raw.s === "reading" ? "reading" : undefined),
    p2p: ((raw.p2p === true || raw.p2p === "1" || raw.p2p === 1) ? true : undefined),
    cam: (raw.cam === "open" ? "open" : undefined),
    ev: ((raw.ev === "offer" || raw.ev === "peer" || raw.ev === "connected") ? raw.ev : undefined),
  }),
  component: ReceivePage,
});

// 送信画面と同じく、状態が変わっても画面の形は変えない。
// 右は 設定 → ボタン → ゲージ → 履歴 の順。高さが変わる履歴は最後に置く。
// カメラと解像度は受信中でも切り替えられる。
// 受信はカメラを動かしている間だけ行うので、ボタンは「受信を開始／停止」と呼ぶ。
// 1件受け終わると自動で次を待ち受けるので、「続けて受信」ボタンは無い。
function ReceivePage()
{
  const { s, p2p: p2pParam, cam, ev } = Route.useSearch();
  // 応答を読んで接続した直後は、P2P がつながっている状態になる。
  const p2p = (p2pParam === true || ev === "connected");
  const reading = (s === "reading");
  return (
    <TwoPane
      primary={<CameraView hits={(reading ? [true, true, true, false] : undefined)} />}
      secondary={(
        <div className="space-y-5">
          <div>
            <p className={labelClass}>カメラ</p>
            <CameraPicker
              cameras={cameras}
              initialOpen={cam === "open"}
            />
          </div>
          <Segmented
            label="解像度"
            options={["標準", "高"]}
            value="高"
          />
          <RunControls
            running={reading}
            startLabel="受信を開始"
            stopLabel="受信を停止"
            href={(reading ? `#/receive${(p2p ? "?p2p=1" : "")}` : `#/receive?s=reading${(p2p ? "&p2p=1" : "")}`)}
          />
          <ProgressBar
            ratio={(reading ? 0.35 : 0)}
            left={(reading ? "受信中　残り 約40秒" : "開始前")}
            right={(reading ? "詳細" : undefined)}
          />
          {(ev != null ? <P2pNotice kind={ev} /> : (p2p && <PeerStatus />))}
          {reading && (
            <FileList
              files={qrHistory}
              canP2p={p2p}
            />
          )}
        </div>
      )}
    />
  );
}
