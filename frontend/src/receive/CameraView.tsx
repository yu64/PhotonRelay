import { useEffect, useRef, useState } from "react";
import type { Point } from "photon";

interface Props
{
  readonly stream: MediaStream | null;
  // useReader の read。映像の1コマごとに呼ぶ。
  readonly read: (source: ImageBitmapSource) => Promise<boolean>;
  // 最後に読めた2次元コードの位置（映像の画素）。緑の枠を描く。
  readonly boxes: readonly (readonly Point[])[];
  // 映像の上に重ねて出す案内（Stage いっぱいの StageMessage とは別）。無ければ出さない。
  readonly overlay: string | null;
}

interface VideoSize
{
  readonly width: number;
  readonly height: number;
}

// カメラの映像を映し、コマごとに read に渡す。
// 固定の枠は置かない（枠があると「1つだけ枠に収める」と受け取られるため）。
// 大きさは決めず、入れ物（Stage）いっぱいに広がる。
export function CameraView({ stream, read, boxes, overlay }: Props)
{
  const video = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState<VideoSize | null>(null);
  useEffect(() => {
    const element = video.current;
    if(element == null || stream == null)
    {
      return;
    }
    element.srcObject = stream;
    let isStopped = false;
    let handle = 0;
    // 前のコマを読み終えてから、次のコマを待つ。
    const onFrame = (): void => {
      const width = element.videoWidth;
      const height = element.videoHeight;
      // 大きさが前と同じなら前の値を返し、毎コマ描き直さないようにする。
      setSize((prev) => (prev?.width === width && prev.height === height
        ? prev
        : { width, height }));
      void read(element).finally(() => {
        if(!isStopped)
        {
          handle = element.requestVideoFrameCallback(onFrame);
        }
      });
    };
    handle = element.requestVideoFrameCallback(onFrame);
    return () => {
      isStopped = true;
      element.cancelVideoFrameCallback(handle);
      element.srcObject = null;
    };
  }, [stream, read]);
  return (
    <div className="relative h-full w-full bg-neutral-700">
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        className={`h-full w-full object-cover ${(stream == null ? "invisible" : "")}`}
      />
      {stream != null && size != null && (
        <svg
          viewBox={`0 0 ${size.width} ${size.height}`}
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {boxes.map((box, i) => (
            <polygon
              key={i}
              points={box.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke="var(--color-ok-strong)"
              strokeWidth={Math.max(size.width / 160, 2)}
              strokeLinejoin="round"
            />
          ))}
        </svg>
      )}
      {/* 状態が変わると文字も変わるので、読み上げる。 */}
      {overlay != null && (
        <p
          aria-live="polite"
          className="absolute inset-x-0 bottom-4 px-4 text-center"
        >
          <span className="rounded-md bg-black/60 px-3 py-1.5 text-sm text-white">
            {overlay}
          </span>
        </p>
      )}
    </div>
  );
}
