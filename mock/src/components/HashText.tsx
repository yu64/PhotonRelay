import { Fragment } from "react";
import { CopyButton } from "./CopyButton";

type Props = {
  hex: string;
  full?: boolean;
  large?: boolean;
  label?: boolean;
};

// SHA-256 を4文字ずつ区切って見比べやすくする。full でなければ先頭と末尾だけ出す。
// 区切りは空白ではなく余白で付け、折り返しは wbr で許すので、選択してコピーしても空白は入らない。コピーボタンは常に全体を写す。
// 見比べるのが主目的の場所では large で大きくし、見出し側で名前を出すなら label を消す。
export function HashText({ hex, full = false, large = false, label = true }: Props)
{
  const groups = hex.match(/.{1,4}/g) ?? [];
  const shown = (full ? groups : [...groups.slice(0, 3), "…", ...groups.slice(-2)]);
  return (
    <div className={(large ? "flex items-start gap-2 font-mono text-base leading-relaxed" : "flex items-center gap-2 font-mono text-xs")}>
      {label && <span className="shrink-0 select-none text-xs text-mute">SHA-256</span>}
      <span className={(full ? "min-w-0" : "min-w-0 select-none")}>
        {shown.map((g, i) => (
          <Fragment key={i}>
            <span className="mr-[0.6ch]">{g}</span>
            <wbr />
          </Fragment>
        ))}
      </span>
      <span className="ml-auto">
        <CopyButton
          text={hex}
          label="ハッシュ値をコピー"
          small={!large}
        />
      </span>
    </div>
  );
}
