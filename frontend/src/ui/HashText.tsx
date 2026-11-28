import { Fragment } from "react";
import { CopyButton } from "@/ui/CopyButton";
import { SHA256_UNAVAILABLE } from "@/util/HashUtil";
import type { Sha256Hex } from "@/util/HashUtil";

// 計算できなかったときの言葉。crypto.subtle が使えるのは https か localhost で開いたときだけ。
const UNAVAILABLE_LABEL = "計算できませんでした。https か localhost で開いてください。";

interface Props
{
  // SHA-256 の16進。まだ計算中なら null、計算できなかったら SHA256_UNAVAILABLE。
  readonly hex: Sha256Hex | null;
  readonly isFull?: boolean;
  // 見比べるのが主な目的の場所（手順の画面など）では大きくする。
  readonly isLarge?: boolean;
  // 見出しで名前を出しているなら、横の「SHA-256」を消す。
  readonly hasLabel?: boolean;
}

// SHA-256 を4文字ずつ区切って見比べやすくする。isFull でなければ先頭と末尾だけ出す。
// 区切りは空白ではなく余白で付け、折り返しは wbr で許すので、
// 選択してコピーしても空白は入らない。コピーボタンは常に全体を写す。
export function HashText({ hex, isFull = false, isLarge = false, hasLabel = true }: Props)
{
  const rowClass = (
    isLarge
      ? "flex items-start gap-2 font-mono text-base leading-relaxed"
      : "flex items-center gap-2 font-mono text-xs"
  );
  const label = (
    hasLabel && <span className="shrink-0 select-none text-xs text-mute">SHA-256</span>
  );
  if(hex == null)
  {
    return (
      <div className={rowClass}>
        {label}
        <span className="text-mute">計算中…</span>
      </div>
    );
  }
  if(hex === SHA256_UNAVAILABLE)
  {
    return (
      <div className={rowClass}>
        {label}
        <span className="font-sans text-ng">{UNAVAILABLE_LABEL}</span>
      </div>
    );
  }
  const groups = hex.match(/.{1,4}/g) ?? [];
  const shown = (isFull ? groups : [...groups.slice(0, 3), "…", ...groups.slice(-2)]);
  return (
    <div className={rowClass}>
      {label}
      <span className={(isFull ? "min-w-0" : "min-w-0 select-none")}>
        {shown.map((group, i) => (
          <Fragment key={i}>
            <span className="mr-[0.6ch]">{group}</span>
            <wbr />
          </Fragment>
        ))}
      </span>
      <span className="ml-auto">
        <CopyButton
          text={hex}
          label="ハッシュ値をコピー"
          isSmall={!isLarge}
        />
      </span>
    </div>
  );
}
