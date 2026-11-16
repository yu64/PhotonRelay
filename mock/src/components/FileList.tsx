import { IconDownload, IconFile, IconFileText, IconPhoto, IconSend } from "@tabler/icons-react";
import type { FileKind, ReceivedFile } from "../mockData";
import { buttonClass } from "../ui";
import { HashText } from "./HashText";

type Props = {
  files: readonly ReceivedFile[];
  canP2p?: boolean;
};

// 受信したファイルの履歴。QR でも P2P でも同じものを使う。上が最新。
// 最新の1件は中身とハッシュ値を見せ、2件以上あれば「すべて保存」を出す。
// P2P の接続情報を読み取っても履歴には並べない（すぐ用済みになるため）。P2pNotice のカードで別に出す。
// ページを閉じると消える（メモリだけに置く）。
export function FileList({ files, canP2p = false }: Props)
{
  const [latest, ...rest] = files;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-mute">受信したファイル</p>
        {files.length >= 2 && (
          <button
            type="button"
            className={buttonClass("secondary")}
          >
            <IconDownload size={16} />
            すべて保存
          </button>
        )}
      </div>
      {latest != null && (
        <LatestCard
          file={latest}
          canP2p={canP2p}
        />
      )}
      <ul>
        {rest.map((f) => (
          <li
            key={f.name + f.time}
            className="flex items-center gap-2 border-t border-line py-2 text-sm first:border-t-0"
          >
            <KindIcon kind={f.kind} />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <span className="text-xs text-mute">{f.size} · {f.time}</span>
            <IconButton label={`${f.name} を保存`}>
              <IconDownload size={16} />
            </IconButton>
            {canP2p && (
              <IconButton label={`${f.name} をP2Pで送る`}>
                <IconSend size={16} />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-mute">ページを閉じると消えます</p>
    </div>
  );
}

type LatestCardProps = {
  file: ReceivedFile;
  canP2p: boolean;
};

function LatestCard({ file, canP2p }: LatestCardProps)
{
  return (
    <div className="mb-2 rounded-lg border border-ok/40 bg-ok-soft p-3 text-sm">
      <div className="flex justify-between gap-3">
        <span className="font-medium text-ok">{file.name}</span>
        <span className="text-xs text-ok">{file.size} · {file.time}</span>
      </div>
      <pre className="my-2 overflow-hidden rounded-md bg-panel p-2 text-xs leading-relaxed text-sub">
        {"報告,値\nrow,1234567890\nrow,1234567890"}
      </pre>
      <HashText hex={file.sha256} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass("secondary")}
        >
          <IconDownload size={16} />
          保存
        </button>
        {canP2p && (
          <button
            type="button"
            className={buttonClass("secondary")}
          >
            <IconSend size={16} />
            P2Pで送る
          </button>
        )}
      </div>
    </div>
  );
}

type KindIconProps = {
  kind: FileKind;
};

function KindIcon({ kind }: KindIconProps)
{
  const Icon = (kind === "image" ? IconPhoto : (kind === "text" ? IconFileText : IconFile));
  return (
    <Icon
      size={18}
      className="text-mute"
    />
  );
}

type IconButtonProps = {
  label: string;
  children: React.ReactNode;
};

function IconButton({ label, children }: IconButtonProps)
{
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="rounded-md border border-line bg-panel p-1.5 text-sub"
    >
      {children}
    </button>
  );
}
