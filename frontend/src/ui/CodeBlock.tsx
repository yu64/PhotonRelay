import { CopyButton } from "@/ui/CopyButton";

interface Props
{
  readonly lines: readonly string[];
  // 行番号を付ける（手で打ち写すコードなど）。行番号は選択・コピーの対象にしない。
  readonly isNumbered?: boolean;
  // 離れた画面から打ち写すときなどに、文字を大きくする。
  readonly isLarge?: boolean;
  // 何をコピーするか（読み上げと吹き出しに出る）。
  readonly copyLabel?: string;
}

// コードやコマンドの表示。文字の大きさはどこでも同じにし、右上にコピーボタンを置く。
// 長い行は折り返さず、横に流す（打ち写すときに行がずれないように）。
export function CodeBlock(
  { lines, isNumbered = false, isLarge = false, copyLabel = "コマンドをコピー" }: Props
)
{
  return (
    <div className="relative">
      <pre
        className={"overflow-x-auto rounded-lg bg-panel p-4 pr-14 font-mono leading-relaxed"
          + ` ${(isLarge ? "text-lg" : "text-sm")}`}
      >
        {lines.map((line, i) => (
          // 空の行も1行の高さを取る（行番号とずれないように）。
          <div
            key={i}
            className="min-h-[1lh]"
          >
            {isNumbered && (
              <span className="mr-4 inline-block w-6 select-none text-right text-mute">
                {i + 1}
              </span>
            )}
            {line}
          </div>
        ))}
      </pre>
      <span className="absolute right-3 top-3">
        <CopyButton
          text={lines.join("\n")}
          label={copyLabel}
        />
      </span>
    </div>
  );
}
