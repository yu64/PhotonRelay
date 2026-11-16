import { QrSheet } from "./QrSheet";

type Props = {
  hits?: readonly boolean[];
};

// カメラ映像のモック。hits が無いときは開始直後の案内だけを出す。
// 固定の枠は置かない（枠があると「1つだけ枠に収める」と受け取られるため）。
export function CameraView({ hits }: Props)
{
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-neutral-700">
      {hits != null && (
        <div className="absolute left-[22%] top-[12%] w-[56%] -rotate-3 shadow-lg">
          <QrSheet
            count={hits.length}
            seed={40}
            hits={hits}
          />
        </div>
      )}
      {hits == null && (
        <p className="absolute inset-x-0 bottom-4 text-center">
          <span className="rounded-md bg-black/60 px-3 py-1.5 text-sm text-white">
            送信側の画面全体を映してください
          </span>
        </p>
      )}
    </div>
  );
}
