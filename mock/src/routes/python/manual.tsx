import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { CodeBlock } from "../../components/CodeBlock";
import { HashText } from "../../components/HashText";
import { ProgressBar } from "../../components/ProgressBar";
import { QrSheet } from "../../components/QrSheet";
import { RunControls } from "../../components/RunControls";
import { Stage } from "../../components/Stage";
import { StepBadge } from "../../components/StepBadge";
import { TwoPane } from "../../components/TwoPane";
import { buttonClass } from "../../ui";

export const Route = createFileRoute("/python/manual")({
  component: ManualPage,
});

const bootLines = [
  "import base64, hashlib, io, zipfile",
  "import cv2",
  "from pyzbar.pyzbar import decode",
  "",
  "cap = cv2.VideoCapture(0)",
  "chunks = {}",
  "total = None",
  "while True:",
  "    ok, frame = cap.read()",
  "    …",
];

const bundleSha = "2bd2a9ef6705949038935c7a10beb0bc76c27d3c5bfe101b864e93bcb9bc2a2f";

// ファイルを持ち込めない端末に、短いコードを手入力して本体を QR で入れる手順。
// 手順2の QR 表示は「QRで送信」画面と同じ組み立て（左に表示、右に操作とゲージ）。
function ManualPage()
{
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link
        to="/python"
        className="block text-sm text-accent"
      >
        ← Python版
      </Link>
      <section className="rounded-lg bg-panel p-4 text-sm">
        <p className="font-medium">必要なもの</p>
        <p className="mt-1 text-sub">
          Python の実行には uv を使います。ライブラリは初回の実行時に uv が自動で入れます（このときだけネット接続が必要です）。
        </p>
        <p className="mt-1 text-sub">Linux と macOS では、別に zbar も必要です（apt install libzbar0 / brew install zbar）。</p>
      </section>
      <Step
        n={1}
        title="下のコードを入力し、boot.py として保存する"
      >
        <CodeBlock
          lines={bootLines}
          numbered
          copyLabel="コードをコピー"
        />
        <div className="mt-2">
          <button
            type="button"
            className={buttonClass("secondary")}
          >
            文字を大きく
          </button>
        </div>
      </Step>
      <Step
        n={2}
        title="boot.py を実行し、カメラをこの画面に向けてから送信を開始する"
      >
        <div className="mb-4">
          <CodeBlock lines={["uv run --with opencv-python --with pyzbar boot.py"]} />
        </div>
        <TwoPane
          primary={(
            <Stage aspect="square">
              <QrSheet
                count={4}
                seed={90}
              />
            </Stage>
          )}
          secondary={(
            <div className="space-y-5">
              <RunControls
                running
                startLabel="送信を開始"
                stopLabel="送信を停止"
                href="#/python/manual"
                fullscreen
              />
              <ProgressBar
                ratio={0.6}
                left="送信中　3周目"
              />
              <p className="text-sm text-sub">受信側で全部そろうまで繰り返し表示します。</p>
            </div>
          )}
        />
      </Step>
      <Step
        n={3}
        title="表示された SHA-256 がこの値と一致するか確かめる"
      >
        <div className="rounded-lg bg-panel p-4">
          <HashText
            hex={bundleSha}
            full
            large
            label={false}
          />
        </div>
        <p className="mt-2 text-xs text-mute">一致しない場合は実行せず、手順2からやり直してください。</p>
      </Step>
      <Step
        n={4}
        title="一致したら準備完了"
      >
        <CodeBlock lines={["uv run relay.py receive", "uv run relay.py send --in ファイル名"]} />
      </Step>
    </div>
  );
}

type StepProps = {
  n: number;
  title: string;
  children: ReactNode;
};

function Step({ n, title, children }: StepProps)
{
  return (
    <section>
      <h2 className="mb-3 flex items-start gap-2 text-[15px] font-medium">
        <StepBadge n={n} />
        {title}
      </h2>
      {children}
    </section>
  );
}
