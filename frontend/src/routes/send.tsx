import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { IconMaximize } from "@tabler/icons-react";
import * as Photon from "photon";
import { useCodeFormat } from "@/photon/CodeFormatContext";
import { CodeSheet } from "@/send/CodeSheet";
import { ContentInfo } from "@/send/ContentInfo";
import { ContentPicker } from "@/send/ContentPicker";
import type { SendContent } from "@/send/SendContent";
import { SEND_SPEED } from "@/send/SendSpeed";
import type { SendSpeedKey } from "@/send/SendSpeed";
import { Segmented } from "@/ui/Segmented";
import { buttonClass } from "@/ui/style";
import { TwoPane } from "@/ui/TwoPane";
import { useSha256 } from "@/util/useSha256";

export const Route = createFileRoute("/send")({
  component: SendPage,
});

const SPEED_OPTIONS = (Object.keys(SEND_SPEED) as SendSpeedKey[]).map((key) => ({
  value: key,
  label: SEND_SPEED[key].label,
}));

// 状態（未選択・選択済み・送信中）が変わっても、画面の形は変えない。
// 左は大きさ固定の表示欄、右は 設定 → ボタン → 送るものの情報 の順。
// 高さが変わりうる情報は最後に置き、ほかの部品の位置がずれないようにする。
// 送る側には進み具合を出さない（噴水符号には何周目という区切りが無い。設計書 §7）。
function SendPage()
{
  const codeFormat = useCodeFormat();
  const [content, setContent] = useState<SendContent | null>(null);
  const [speedKey, setSpeedKey] = useState<SendSpeedKey>("NORMAL");
  const [isRunning, setRunning] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const speed = SEND_SPEED[speedKey];
  const options = {
    codeFormat,
    sheetSize: speed.sheetSize,
    interval: speed.interval,
    isRunning,
  };
  // 形式ごとに1つずつ。送るものが無い方は null を渡し、何も出さない。
  const fileSender = Photon.useSender(
    (content?.kind === "file" ? content.file : null),
    Photon.DataFormat.FILE,
    options
  );
  const textSender = Photon.useSender(
    (content?.kind === "text" ? content.text : null),
    Photon.DataFormat.TEXT,
    options
  );
  const sheet = (content?.kind === "text" ? textSender.sheet : fileSender.sheet);
  const sha256 = useSha256(content?.bytes ?? null);
  return (
    <TwoPane
      primary={(
        <div
          ref={stage}
          className="aspect-square overflow-hidden rounded-lg [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:justify-center [&:fullscreen]:rounded-none [&:fullscreen]:bg-white"
        >
          <div className="h-full w-full [:fullscreen>&]:aspect-square [:fullscreen>&]:w-auto [:fullscreen>&]:max-w-full">
            {(
              isRunning
                ? <CodeSheet sheet={sheet} />
                : (
                  <ContentPicker
                    content={content}
                    onPick={setContent}
                  />
                )
            )}
          </div>
        </div>
      )}
      secondary={(
        <div className="space-y-5">
          <Segmented
            label="速度"
            options={SPEED_OPTIONS}
            value={speedKey}
            onChange={setSpeedKey}
            disabled={isRunning}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!isRunning && content == null}
              className={`flex-1 ${buttonClass((isRunning ? "secondary" : "primary"), true)}`}
              onClick={() => setRunning(!isRunning)}
            >
              {(isRunning ? "送信を停止" : "送信を開始")}
            </button>
            <button
              type="button"
              disabled={!isRunning}
              className={buttonClass("secondary")}
              onClick={() => {
                void stage.current?.requestFullscreen();
              }}
            >
              <IconMaximize size={16} />
              全画面
            </button>
          </div>
          <ContentInfo
            content={content}
            sha256={sha256}
            isRunning={isRunning}
          />
        </div>
      )}
    />
  );
}
