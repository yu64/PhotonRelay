import { Link, createFileRoute } from "@tanstack/react-router";
import { IconDownload } from "@tabler/icons-react";
import { CodeBlock } from "../../components/CodeBlock";
import { TwoPane } from "../../components/TwoPane";
import { buttonClass } from "../../ui";

export const Route = createFileRoute("/python/")({
  component: PythonPage,
});

function PythonPage()
{
  return (
    <div className="space-y-5">
      <p className="text-sm text-sub">
        ブラウザを使えない端末でも、Python（uv）とカメラがあれば同じように送受信できます。
      </p>
      <TwoPane
        primary={(
          <div className="flex h-full flex-col rounded-lg bg-panel p-4 text-sm">
            <p className="mb-3 font-medium">ファイルを持ち込める場合</p>
            <button
              type="button"
              className={`mt-auto self-start ${buttonClass("primary")}`}
            >
              <IconDownload size={16} />
              ダウンロード
            </button>
          </div>
        )}
        secondary={(
          <div className="flex h-full flex-col rounded-lg bg-panel p-4 text-sm">
            <p className="font-medium">ファイルを持ち込めない場合</p>
            <p className="mb-3 mt-1 text-sub">短いコード（22行）を手入力し、本体をQRで受信します。</p>
            <Link
              to="/python/manual"
              className={`mt-auto self-start ${buttonClass("secondary")}`}
            >
              手順を表示
            </Link>
          </div>
        )}
      />
      <CodeBlock lines={["uv run relay.py receive", "uv run relay.py send --in ファイル名"]} />
    </div>
  );
}
