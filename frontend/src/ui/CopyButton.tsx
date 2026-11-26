import { useEffect, useState } from "react";
import type { Icon } from "@tabler/icons-react";
import { IconCheck, IconCopy, IconX } from "@tabler/icons-react";
import { ICON_BUTTON_CLASS } from "@/ui/style";

interface Props
{
  readonly text: string;
  // 何をコピーするか（読み上げと吹き出しに出る）。
  readonly label: string;
  readonly isSmall?: boolean;
  // ふだん出すアイコン。リンクのコピーなどで変える。
  readonly icon?: Icon;
}

// 押したあと、結果のアイコンを出しておく時間（ミリ秒）。
const RESULT_DURATION = 1500;

type CopyResult = "DONE" | "FAILED";

// コピーはどこでもこのアイコンボタンで行う。
// 押したら、しばらくチェック（失敗ならバツ）に変えて、コピーできたかを見せる。
export function CopyButton({ text, label, isSmall = false, icon = IconCopy }: Props)
{
  const [result, setResult] = useState<CopyResult | null>(null);
  useEffect(() => {
    if(result == null)
    {
      return;
    }
    const timer = setTimeout(() => setResult(null), RESULT_DURATION);
    return () => clearTimeout(timer);
  }, [result]);
  const ShownIcon = (result === "DONE" ? IconCheck : (result === "FAILED" ? IconX : icon));
  const resultText = (
    result === "DONE"
      ? "コピーしました"
      : (result === "FAILED" ? "コピーできませんでした" : null)
  );
  const title = resultText ?? label;
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      className={ICON_BUTTON_CLASS}
      onClick={() => {
        void copyText(text).then((isCopied) => setResult(isCopied ? "DONE" : "FAILED"));
      }}
    >
      <ShownIcon
        size={(isSmall ? 14 : 16)}
        className={(result === "DONE" ? "text-ok" : (result === "FAILED" ? "text-ng" : undefined))}
      />
      {/* アイコンと吹き出しは目でしか分からないので、結果を読み上げる。 */}
      <span
        className="sr-only"
        aria-live="polite"
      >
        {resultText}
      </span>
    </button>
  );
}

// クリップボードに書く。できたら true。
// Clipboard API が使えないとき（https でない、許可されていない）は、選択してコピーする古いやり方で試す。
async function copyText(text: string): Promise<boolean>
{
  try
  {
    await navigator.clipboard.writeText(text);
    return true;
  }
  catch
  {
    return copyBySelection(text);
  }
}

function copyBySelection(text: string): boolean
{
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  try
  {
    return document.execCommand("copy");
  }
  catch
  {
    return false;
  }
  finally
  {
    area.remove();
  }
}
