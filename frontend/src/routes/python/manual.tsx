import { useRef, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  BOOT_BUNDLE,
  PREPARE_COMMAND,
  RELAY_COMMANDS,
  STAGE0_COMMAND,
  STAGE0_LINES,
} from "@/boot/BootBundle";
import { useBootSender } from "@/boot/useBootSender";
import { CodeSheet } from "@/code/CodeSheet";
import { useSha256 } from "@/send/useSha256";
import { CodeBlock } from "@/ui/CodeBlock";
import { FieldMessage } from "@/ui/FieldMessage";
import { FullscreenButton } from "@/ui/FullscreenButton";
import { HashText } from "@/ui/HashText";
import { ProgressBar } from "@/ui/ProgressBar";
import { RunControls } from "@/ui/RunControls";
import { Stage } from "@/ui/Stage";
import { StageMessage } from "@/ui/StageMessage";
import { Step } from "@/ui/Step";
import { buttonClass } from "@/ui/style";
import { TwoPane } from "@/ui/TwoPane";

export const Route = createFileRoute("/python/manual")({
  component: ManualPage,
});

// ファイルを持ち込めない端末に、短いコード（stage-0）を手入力して、本体（stage-1）を QR で入れる手順。
// 手順2の QR は「QRで送信」画面と同じ組み立て（左に QR、右に操作とゲージ）。
function ManualPage()
{
  const [isLarge, setLarge] = useState(false);
  const [isRunning, setRunning] = useState(false);
  // 全画面にできなかったわけ。ボタンの下に出す。
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const sender = useBootSender(BOOT_BUNDLE, isRunning);
  const sha256 = useSha256(BOOT_BUNDLE);
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link
        to="/python"
        className="inline-block text-sm text-accent hover:underline"
      >
        ← Python版
      </Link>
      <section className="space-y-3">
        <div className="rounded-lg bg-panel p-4 text-sm">
          <p className="font-medium">隔離する前に</p>
          <p className="mt-1 text-sub">
            Python の実行には uv を使います。
            ネットにつながっているうちに、下のコマンドを一度実行してください。使うライブラリを uv のキャッシュに入れます。
          </p>
          <p className="mt-1 text-sub">
            隔離したあとは、コマンドに --offline を付けて、キャッシュだけで動かします。
          </p>
          <p className="mt-1 text-sub">
            Linux と macOS では、別に zbar も入れておきます（apt install libzbar0 / brew install zbar）。
          </p>
        </div>
        <CodeBlock lines={[PREPARE_COMMAND]} />
      </section>
      <Step
        n={1}
        title="下のコードを入力し、boot.py として保存する"
      >
        <CodeBlock
          lines={STAGE0_LINES}
          isNumbered
          isLarge={isLarge}
          copyLabel="コードをコピー"
        />
        <div className="mt-2">
          <button
            type="button"
            aria-pressed={isLarge}
            className={buttonClass("secondary")}
            onClick={() => setLarge(!isLarge)}
          >
            {(isLarge ? "文字を小さく" : "文字を大きく")}
          </button>
        </div>
      </Step>
      <Step
        n={2}
        title="boot.py を実行し、カメラをこの画面に向けてから送信を開始する"
      >
        <div className="mb-4">
          <CodeBlock lines={[STAGE0_COMMAND]} />
        </div>
        <TwoPane
          primary={(
            <Stage
              aspect="square"
              ref={stage}
            >
              {(
                isRunning
                  ? <CodeSheet sheet={sender.sheet} />
                  : <StageMessage>送信を開始すると、ここに QR を出します</StageMessage>
              )}
            </Stage>
          )}
          secondary={(
            <div className="space-y-5">
              <div>
                <RunControls
                  isRunning={isRunning}
                  startLabel="送信を開始"
                  stopLabel="送信を停止"
                  onToggle={() => {
                    setFullscreenError(null);
                    setRunning(!isRunning);
                  }}
                >
                  <FullscreenButton
                    target={stage}
                    disabled={!isRunning}
                    onError={setFullscreenError}
                  />
                </RunControls>
                {fullscreenError != null && (
                  <FieldMessage tone="ng">{fullscreenError}</FieldMessage>
                )}
              </div>
              <ProgressBar
                ratio={sender.ratio}
                left={toLapLabel(sender.lap, isRunning)}
              />
              <p className="text-sm text-sub">受信側で全部そろうまで繰り返し表示します。</p>
            </div>
          )}
        />
      </Step>
      <Step
        n={3}
        title="表示された SHA-256 がこの値と一致したら、y を入力する"
      >
        <div className="rounded-lg bg-panel p-4">
          <HashText
            hex={sha256}
            isFull
            isLarge
            hasLabel={false}
          />
        </div>
        <p className="mt-2 text-xs text-mute">y を入力すると、本体を展開します。一致しない場合は n を入力し、手順2からやり直してください。</p>
      </Step>
      <Step
        n={4}
        title="一致したら準備完了"
      >
        <CodeBlock lines={RELAY_COMMANDS} />
      </Step>
    </div>
  );
}

// ゲージの下の文字。何周目かを出す。
function toLapLabel(lap: number, isRunning: boolean): string
{
  if(lap === 0)
  {
    return "まだ送っていません";
  }
  return `${(isRunning ? "送信中" : "停止中")}　${lap}周目`;
}
