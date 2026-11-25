import { useEffect, useState } from "react";

export interface CameraState
{
  // 映している映像。止めているあいだと、開けていないあいだは null。
  readonly stream: MediaStream | null;
  // 使えるカメラ。名前はブラウザが返すまま（言い換えるとレンズの区別が消える）。
  // 許可をもらうまでは、名前が空のことがある。
  readonly devices: readonly MediaDeviceInfo[];
  // 開けなかったときの理由。
  readonly error: Error | null;
}

export type CameraResolution = "STANDARD" | "HIGH";

// 解像度ごとに頼む横幅。高いほど密な2次元コードを読めるが、1コマの処理は重くなる。
const RESOLUTION_WIDTH: Readonly<Record<CameraResolution, number>> = {
  STANDARD: 1280,
  HIGH: 1920,
};

interface Opened
{
  readonly key: string;
  readonly stream: MediaStream | null;
  readonly error: Error | null;
}

// isActive のあいだだけカメラを開く。deviceId が null なら、背面のカメラを頼む。
// カメラや解像度を変えたら、開き直す。
export function useCamera(
  isActive: boolean,
  deviceId: string | null,
  resolution: CameraResolution
): CameraState
{
  const [opened, setOpened] = useState<Opened | null>(null);
  const [devices, setDevices] = useState<readonly MediaDeviceInfo[]>([]);
  const key = `${deviceId ?? ""}/${resolution}`;
  useEffect(() => {
    if(!isActive)
    {
      return;
    }
    let isCurrent = true;
    let stream: MediaStream | null = null;
    const width = RESOLUTION_WIDTH[resolution];
    const video: MediaTrackConstraints = (
      deviceId == null
        ? { facingMode: "environment", width: { ideal: width } }
        : { deviceId: { exact: deviceId }, width: { ideal: width } }
    );
    void openCamera(video).then(
      (opened) => {
        if(!isCurrent)
        {
          stopStream(opened);
          return;
        }
        stream = opened;
        setOpened({ key, stream: opened, error: null });
        // 許可をもらったあとなら、カメラの名前が取れる。
        void listCameras().then((found) => {
          if(isCurrent)
          {
            setDevices(found);
          }
        });
      },
      (e: unknown) => {
        if(isCurrent)
        {
          setOpened({ key, stream: null, error: toCameraError(e) });
        }
      }
    );
    return () => {
      isCurrent = false;
      if(stream != null)
      {
        stopStream(stream);
      }
    };
  }, [isActive, deviceId, resolution, key]);
  // 止めたあとと、開き直しているあいだは、前の映像を出さない。
  const current = (isActive && opened != null && opened.key === key ? opened : null);
  return {
    stream: current?.stream ?? null,
    devices,
    error: current?.error ?? null,
  };
}

async function openCamera(video: MediaTrackConstraints): Promise<MediaStream>
{
  if(navigator.mediaDevices?.getUserMedia == null)
  {
    throw new Error("このページではカメラを使えません（https か localhost で開いてください）");
  }
  return await navigator.mediaDevices.getUserMedia({ video, audio: false });
}

async function listCameras(): Promise<MediaDeviceInfo[]>
{
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((device) => device.kind === "videoinput");
}

function stopStream(stream: MediaStream): void
{
  for(const track of stream.getTracks())
  {
    track.stop();
  }
}

// よくある失敗は、何をすればよいかが分かる言葉にする。
function toCameraError(e: unknown): Error
{
  if(e instanceof DOMException)
  {
    if(e.name === "NotAllowedError")
    {
      return new Error("カメラを使う許可がありません。ブラウザの設定で許可してください", { cause: e });
    }
    if(e.name === "NotFoundError" || e.name === "OverconstrainedError")
    {
      return new Error("使えるカメラが見つかりません", { cause: e });
    }
    if(e.name === "NotReadableError")
    {
      return new Error("カメラをほかのアプリが使っています", { cause: e });
    }
  }
  return (e instanceof Error ? e : new Error(String(e)));
}
