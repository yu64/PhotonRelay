import { createFileRoute } from "@tanstack/react-router";
import { IconChevronDown, IconFileText } from "@tabler/icons-react";
import { DropZone } from "../components/DropZone";
import { HashText } from "../components/HashText";
import { ProgressBar } from "../components/ProgressBar";
import { QrSheet } from "../components/QrSheet";
import { RunControls } from "../components/RunControls";
import { Segmented } from "../components/Segmented";
import { Stage } from "../components/Stage";
import { TwoPane } from "../components/TwoPane";
import { sendingFile } from "../mockData";
import { disabledClass } from "../ui";

type SendState = "empty" | "ready" | "sending";

type Search = {
  s?: SendState;
};

export const Route = createFileRoute("/send")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    s: ((raw.s === "ready" || raw.s === "sending") ? raw.s : undefined),
  }),
  component: SendPage,
});

// 状態（未選択・選択済み・送信中）が変わっても、画面の形は変えない。
// 左は大きさ固定の表示欄、右は 設定 → ボタン → ゲージ → ファイル情報 の順で、どの状態でも全部出す。
// 高さが変わりうるファイル情報は最後に置き、ほかの部品の位置がずれないようにする。
function SendPage()
{
  const { s } = Route.useSearch();
  const state: SendState = s ?? "empty";
  const sending = (state === "sending");
  return (
    <TwoPane
      primary={(
        <Stage aspect="square">
          <StageContent state={state} />
        </Stage>
      )}
      secondary={(
        <div className="space-y-5">
          <Segmented
            label="速度"
            options={["低速（安定）", "標準", "高速"]}
            value="標準"
            disabled={sending}
          />
          <p className={`flex items-center gap-1 text-xs text-mute ${(sending ? disabledClass : "")}`}>
            <IconChevronDown size={14} />
            詳細設定
          </p>
          <RunControls
            running={sending}
            startLabel="送信を開始"
            stopLabel="送信を停止"
            href={(sending ? "#/send?s=ready" : "#/send?s=sending")}
            canStart={state !== "empty"}
            fullscreen
          />
          <ProgressBar
            ratio={(sending ? 0.72 : 0)}
            left={(sending ? "送信中　残り 約4秒" : "開始前")}
            right={(sending ? "詳細" : undefined)}
          />
          <FileInfo state={state} />
        </div>
      )}
    />
  );
}

type StateProps = {
  state: SendState;
};

function StageContent({ state }: StateProps)
{
  if(state === "sending") return <QrSheet count={4} />;
  if(state === "ready")
  {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-mute/60 px-4 text-center text-sm">
        <IconFileText
          size={40}
          className="text-mute"
        />
        <p className="font-medium">{sendingFile.name}</p>
        <p className="text-xs text-sub">クリックまたはドラッグで選び直す</p>
      </div>
    );
  }
  return (
    <DropZone
      note="テキストの貼り付けも可"
      fill
    />
  );
}

function FileInfo({ state }: StateProps)
{
  if(state === "empty")
  {
    return (
      <p className="rounded-lg bg-panel p-4 text-sm text-sub">
        受信側でも PhotonRelay の「QRで受信」を開いてください。
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-lg bg-panel p-4">
      <p className="text-sm">
        <span className="font-medium">{sendingFile.name}</span>
        <span className="ml-2 text-xs text-mute">{sendingFile.size}</span>
      </p>
      <HashText
        hex={sendingFile.sha256}
        full
      />
      <p className="text-xs text-sub">
        {(state === "sending" ? "受信側で完了するまで表示を続けてください。" : "受信側でも PhotonRelay の「QRで受信」を開いてください。")}
      </p>
    </div>
  );
}
