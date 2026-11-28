import { Link, createFileRoute } from "@tanstack/react-router";
import { IconDownload } from "@tabler/icons-react";
import { BOOT_BUNDLE, BOOT_BUNDLE_NAME, RELAY_COMMANDS, STAGE0_LINES } from "@/boot/BootBundle";
import { useSha256 } from "@/send/useSha256";
import { CodeBlock } from "@/ui/CodeBlock";
import { HashText } from "@/ui/HashText";
import { buttonClass } from "@/ui/style";
import { TwoPane } from "@/ui/TwoPane";
import { formatSize, saveBytes } from "@/util/FileUtil";

export const Route = createFileRoute("/python/")({
  component: PythonPage,
});

// ブラウザを使えない端末向けの Python 版の入口。
// 本体（stage-1）を持ち込めるならダウンロード、持ち込めないなら手順の画面で QR から入れる。
function PythonPage()
{
  const sha256 = useSha256(BOOT_BUNDLE);
  return (
    <div className="space-y-5">
      <p className="text-sm text-sub">
        ブラウザを使えない端末でも、Python（uv）とカメラがあれば同じように送受信できます。
      </p>
      <TwoPane
        primary={(
          <div className="flex h-full flex-col gap-3 rounded-lg bg-panel p-4 text-sm">
            <div>
              <p className="font-medium">ファイルを持ち込める場合</p>
              <p className="mt-1 text-sub">
                {`${BOOT_BUNDLE_NAME}（${formatSize(BOOT_BUNDLE.length)}）を展開して使います。`}
              </p>
            </div>
            <HashText hex={sha256} />
            <button
              type="button"
              className={`mt-auto self-start ${buttonClass("primary")}`}
              onClick={() => saveBytes(BOOT_BUNDLE_NAME, BOOT_BUNDLE)}
            >
              <IconDownload size={16} />
              ダウンロード
            </button>
          </div>
        )}
        secondary={(
          <div className="flex h-full flex-col gap-3 rounded-lg bg-panel p-4 text-sm">
            <div>
              <p className="font-medium">ファイルを持ち込めない場合</p>
              <p className="mt-1 text-sub">
                {`短いコード（${STAGE0_LINES.length}行）を手入力し、本体をQRで受信します。`}
              </p>
            </div>
            <Link
              to="/python/manual"
              className={`mt-auto self-start ${buttonClass("secondary")}`}
            >
              手順を表示
            </Link>
          </div>
        )}
      />
      <CodeBlock lines={RELAY_COMMANDS} />
      <p className="text-xs text-mute">
        ライブラリは、ネットにつながっているうちに uv のキャッシュに入れておきます（
        <Link
          to="/python/manual"
          className="text-accent hover:underline"
        >
          手順の画面
        </Link>
        の「ネットにつながっているうちに」）。
      </p>
    </div>
  );
}
