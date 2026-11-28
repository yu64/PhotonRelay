import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import * as Photon from "photon";
import { useCodeFormat } from "@/code/CodeFormatContext";
import { CodeSheet } from "@/code/CodeSheet";
import { ContentInfo } from "@/send/ContentInfo";
import { ContentPicker } from "@/send/ContentPicker";
import type { SendContent } from "@/send/SendContent";
import { CUSTOM_INTERVALS, CUSTOM_SHEET_SIZES, SEND_SPEED } from "@/send/SendSpeed";
import type { SendSpeedKey } from "@/send/SendSpeed";
import { FieldMessage } from "@/ui/FieldMessage";
import { FullscreenButton } from "@/ui/FullscreenButton";
import { RunControls } from "@/ui/RunControls";
import { Segmented } from "@/ui/Segmented";
import { Stage } from "@/ui/Stage";
import { TwoPane } from "@/ui/TwoPane";
import { useSha256 } from "@/send/useSha256";

export const Route = createFileRoute("/send")({
  component: SendPage,
});

// 決まった速さに加えて、並べ方と間隔を自分で選ぶ「カスタム」を置く。
type SpeedChoice = SendSpeedKey | "CUSTOM";

const SPEED_OPTIONS: readonly { value: SpeedChoice; label: string }[] = [
  ...(Object.keys(SEND_SPEED) as SendSpeedKey[]).map((key) => ({
    value: key,
    label: SEND_SPEED[key].label,
  })),
  { value: "CUSTOM", label: "カスタム" },
];

// Segmented の値は文字列なので、数は文字列にして渡す。
const SHEET_SIZE_OPTIONS = CUSTOM_SHEET_SIZES.map((size) => {
  const side = Math.sqrt(size);
  return { value: String(size), label: `${side}×${side}` };
});

const INTERVAL_OPTIONS = CUSTOM_INTERVALS.map((interval) => ({
  value: String(interval),
  label: `${interval}ms`,
}));

// 状態（未選択・選択済み・送信中）が変わっても、画面の形は変えない。
// 高さが変わりうる送るものの情報は最後に置き、ほかの部品の位置がずれないようにする。
// 送る側には進み具合を出さない（噴水符号には何周目という区切りが無い。設計書 §7）。
function SendPage()
{
  const codeFormat = useCodeFormat();
  const [content, setContent] = useState<SendContent | null>(null);
  const [speedKey, setSpeedKey] = useState<SpeedChoice>("NORMAL");
  // カスタムの値は、ほかの速さに切り替えても残す。
  const [customSheetSize, setCustomSheetSize] = useState(SEND_SPEED.NORMAL.sheetSize);
  const [customInterval, setCustomInterval] = useState(SEND_SPEED.NORMAL.interval);
  const [isRunning, setRunning] = useState(false);
  // 送るものを選べなかったわけ。ボタンの下に出す。
  const [pickError, setPickError] = useState<string | null>(null);
  // 全画面にできなかったわけ。ボタンの下に出す。
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const isCustom = speedKey === "CUSTOM";
  const options = {
    codeFormat,
    sheetSize: (isCustom ? customSheetSize : SEND_SPEED[speedKey].sheetSize),
    interval: (isCustom ? customInterval : SEND_SPEED[speedKey].interval),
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
        <Stage
          aspect="square"
          ref={stage}
        >
          {(
            isRunning
              ? <CodeSheet sheet={sheet} />
              : (
                <ContentPicker
                  content={content}
                  onPick={setContent}
                  onError={setPickError}
                />
              )
          )}
        </Stage>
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
          {isCustom && (
            <div className="space-y-3 rounded-lg border border-line p-3">
              <Segmented
                label="並べ方"
                options={SHEET_SIZE_OPTIONS}
                value={String(customSheetSize)}
                onChange={(value) => setCustomSheetSize(Number(value))}
                disabled={isRunning}
              />
              <Segmented
                label="切り替える間隔"
                options={INTERVAL_OPTIONS}
                value={String(customInterval)}
                onChange={(value) => setCustomInterval(Number(value))}
                disabled={isRunning}
              />
            </div>
          )}
          <div>
            <RunControls
              isRunning={isRunning}
              startLabel="送信を開始"
              stopLabel="送信を停止"
              canStart={content != null}
              onToggle={() => {
                // 選び直す場所は送信中は出さないので、選べなかったわけもそこで消す。
                setPickError(null);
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
            {pickError != null && <FieldMessage tone="ng">{pickError}</FieldMessage>}
            {fullscreenError != null && <FieldMessage tone="ng">{fullscreenError}</FieldMessage>}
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
