import type { SendContent } from "@/send/SendContent";
import { HashText } from "@/ui/HashText";
import { formatSize } from "@/util/FileUtil";
import type { Sha256Hex } from "@/util/HashUtil";

interface Props
{
  readonly content: SendContent | null;
  readonly sha256: Sha256Hex | null;
  readonly isRunning: boolean;
}

// 送るものの名前・大きさ・SHA-256。受信側に出る値と見比べる。
export function ContentInfo({ content, sha256, isRunning }: Props)
{
  if(content == null)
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
        <span className="font-medium">
          {(content.kind === "file" ? content.file.name : "貼り付けたテキスト")}
        </span>
        <span className="ml-2 text-xs text-mute">{formatSize(content.bytes.length)}</span>
      </p>
      <HashText
        hex={sha256}
        isFull
      />
      <p className="text-xs text-sub">
        {(
          isRunning
            ? "受信側で完了するまで表示を続けてください。"
            : "受信側でも PhotonRelay の「QRで受信」を開いてください。"
        )}
      </p>
    </div>
  );
}
