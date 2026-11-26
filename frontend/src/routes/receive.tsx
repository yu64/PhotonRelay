import { useId, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import * as Photon from "photon";
import { PeerStatus } from "@/p2p/PeerStatus";
import { usePeer } from "@/p2p/PeerContext";
import { PEER_LINK_FORMAT } from "@/p2p/PeerLink";
import { PeerOffer } from "@/p2p/PeerOffer";
import { PeerProgressBar } from "@/p2p/PeerProgressBar";
import { useCodeFormat } from "@/code/CodeFormatContext";
import { CameraPicker } from "@/receive/CameraPicker";
import { CameraView } from "@/receive/CameraView";
import { useReceived } from "@/received/ReceivedContext";
import { ReceivedList } from "@/received/ReceivedList";
import { useCamera } from "@/receive/useCamera";
import type { CameraResolution, CameraState } from "@/receive/useCamera";
import { FieldMessage } from "@/ui/FieldMessage";
import { ProgressBar } from "@/ui/ProgressBar";
import { RunControls } from "@/ui/RunControls";
import { Segmented } from "@/ui/Segmented";
import { Stage } from "@/ui/Stage";
import { LABEL_CLASS } from "@/ui/style";
import { TwoPane } from "@/ui/TwoPane";

export const Route = createFileRoute("/receive")({
  component: ReceivePage,
});

const RESOLUTION_OPTIONS: readonly { value: CameraResolution; label: string }[] = [
  { value: "STANDARD", label: "標準" },
  { value: "HIGH", label: "高" },
];

// テキストを保存するときの名前。
const TEXT_FILE_NAME = "受信したテキスト.txt";

// 送信画面と同じく、状態が変わっても画面の形は変えない。
// 高さが変わる履歴は最後に置く。
// カメラと解像度は受信中でも切り替えられる。
// 受信はカメラを動かしている間だけ行うので、ボタンは「受信を開始／停止」と呼ぶ。
// 1件受け終わると自動で次を待ち受けるので、「続けて受信」ボタンは無い。
// P2P の接続用のリンクを読んだら、申し込みのカードを出し、この画面のままつなげる。
// P2P でつながっているあいだは、QR で受け取ったものを P2P で送れる（P2P で受け取ったものは P2P の画面に出す）。
function ReceivePage()
{
  const codeFormat = useCodeFormat();
  const [isReceiving, setReceiving] = useState(false);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [resolution, setResolution] = useState<CameraResolution>("HIGH");
  const cameraPickerId = useId();
  const { items, add } = useReceived().qr;
  const peer = usePeer();
  // 読み取った P2P の接続用のリンクの、相手の ID。つながったら用済み。
  const [offeredId, setOfferedId] = useState<string | null>(null);
  const isConnected = (peer.status === "CONNECTED");
  // 申し込みの相手とつながったら、カードを消す。切れたあとに古い申し込みがまた出ないようにするため。
  if(offeredId != null && isConnected && Photon.toPeerId(offeredId) === peer.peerId)
  {
    setOfferedId(null);
  }
  const handlers = [
    Photon.on(PEER_LINK_FORMAT, setOfferedId),
    Photon.on(Photon.DataFormat.FILE, (file) => add(file.name, file.data)),
    Photon.on(Photon.DataFormat.TEXT, (text) => {
      add(TEXT_FILE_NAME, new TextEncoder().encode(text));
    }),
  ];
  const reader = Photon.useReader(handlers, { codeFormat, enabled: isReceiving });
  const camera = useCamera(isReceiving, deviceId, resolution);
  const activeDeviceId = camera.stream?.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  const progress = (
    reader.getProgress(Photon.DataFormat.FILE) ?? reader.getProgress(Photon.DataFormat.TEXT)
  );
  return (
    <TwoPane
      primary={(
        <Stage aspect="camera">
          <CameraView
            stream={camera.stream}
            read={reader.read}
            boxes={reader.boxes}
            overlay={toOverlay(isReceiving, camera, reader.boxes.length > 0 || progress != null)}
          />
        </Stage>
      )}
      secondary={(
        <div className="space-y-5">
          <div>
            <label
              htmlFor={cameraPickerId}
              className={`block ${LABEL_CLASS}`}
            >
              カメラ
            </label>
            <CameraPicker
              id={cameraPickerId}
              devices={camera.devices}
              deviceId={deviceId}
              activeDeviceId={activeDeviceId}
              onChange={setDeviceId}
            />
          </div>
          <Segmented
            label="解像度"
            options={RESOLUTION_OPTIONS}
            value={resolution}
            onChange={setResolution}
          />
          <RunControls
            isRunning={isReceiving}
            startLabel="受信を開始"
            stopLabel="受信を停止"
            onToggle={() => setReceiving(!isReceiving)}
          />
          <div>
            <ProgressBar
              ratio={toProgressRatio(progress)}
              left={toProgressLabel(isReceiving, progress)}
              right={toCountLabel(progress)}
            />
            {reader.error != null && (
              <FieldMessage tone="ng">読み取りに失敗しました：{reader.error.message}</FieldMessage>
            )}
          </div>
          {(offeredId != null && !isConnected) && (
            <PeerOffer
              peerId={offeredId}
              peer={peer}
            />
          )}
          {isConnected && (
            <div className="space-y-3">
              <PeerStatus peerName={peer.peerName} />
              {/* 「接続済み」は上の行で分かるので、送り始めるまでゲージは出さない。 */}
              {/* P2P で受け取ったものは P2P の画面に出すので、ここでは送る側だけを見せる。 */}
              {(peer.progress?.direction === "SEND" || peer.error != null) && (
                <PeerProgressBar peer={peer} />
              )}
            </div>
          )}
          <ReceivedList
            items={items}
            onSend={(isConnected ? peer.sendFile : undefined)}
          />
        </div>
      )}
    />
  );
}

// 映像の上に出す案内。2次元コードが映っているか、組み立ての途中なら出さない。
function toOverlay(
  isReceiving: boolean,
  camera: CameraState,
  isReading: boolean
): string | null
{
  if(camera.error != null)
  {
    return camera.error.message;
  }
  if(!isReceiving)
  {
    return "「受信を開始」を押すとカメラが動きます";
  }
  if(camera.stream == null)
  {
    return "カメラを開いています…";
  }
  return (isReading ? null : "送信側の画面全体を映してください");
}

// 揃うまでは 99% で止める。目安の枚数を読んでも、揃わないことがあるため。
const MAX_READING_RATIO = 0.99;

// ゲージの割合。読めた枚数を、要る枚数の目安で割る（FrameProgress を参照）。
function toProgressRatio(progress: Photon.FrameProgress | null): number
{
  if(progress == null)
  {
    return 0;
  }
  return Math.min(progress.readCount / progress.completeCount, MAX_READING_RATIO);
}

function toProgressLabel(isReceiving: boolean, progress: Photon.FrameProgress | null): string
{
  if(!isReceiving)
  {
    return "開始前";
  }
  return (progress == null ? "待ち受け中" : `受信中　${Math.round(toProgressRatio(progress) * 100)}%`);
}

// 読めた枚数と目安。目安は前後するので「約」を付ける。
function toCountLabel(progress: Photon.FrameProgress | null): string | undefined
{
  if(progress == null)
  {
    return undefined;
  }
  return `${progress.readCount} / 約 ${progress.completeCount} 枚`;
}
