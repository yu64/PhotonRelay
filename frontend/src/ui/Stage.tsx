import type { ReactNode, Ref } from "react";

// 左の欄の形。square は2次元コード、camera はカメラの映像（4:3）。
export type StageAspect = "square" | "camera";

interface Props
{
  readonly aspect: StageAspect;
  readonly children: ReactNode;
  // 全画面にするとき（requestFullscreen）に使う。
  readonly ref?: Ref<HTMLDivElement>;
}

const ASPECT_CLASS: Readonly<Record<StageAspect, string>> = {
  square: "aspect-square",
  camera: "aspect-[4/3]",
};

// 全画面にしたときは、白地の真ん中に正方形で出す（読み取りやすいよう、地を白くする）。
// 全画面にしない欄に付いていても何も起きないので、どの Stage にも付ける。
const FULLSCREEN_CLASS = "[&:fullscreen]:flex [&:fullscreen]:items-center"
  + " [&:fullscreen]:justify-center [&:fullscreen]:rounded-none [&:fullscreen]:bg-white";

const FULLSCREEN_INNER_CLASS = "[:fullscreen>&]:aspect-square [:fullscreen>&]:w-auto"
  + " [:fullscreen>&]:max-w-full";

// 左の主役（2次元コード・カメラ・ファイルの置き場）を入れる、大きさ固定の欄。
// 左の欄はいつも Stage。大きさを変えない。点線の枠は DropZone だけ（置ける所だと分かるように）。
// 待ちや失敗は StageMessage で出す。
export function Stage({ aspect, children, ref }: Props)
{
  return (
    <div
      ref={ref}
      className={`${ASPECT_CLASS[aspect]} overflow-hidden rounded-lg ${FULLSCREEN_CLASS}`}
    >
      <div className={`h-full w-full ${FULLSCREEN_INNER_CLASS}`}>
        {children}
      </div>
    </div>
  );
}
