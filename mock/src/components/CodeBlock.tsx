import { CopyButton } from "./CopyButton";

type Props = {
  lines: readonly string[];
  numbered?: boolean;
  copyLabel?: string;
};

// コードやコマンドの表示。文字の大きさはどこでも同じにし、右上にコピーボタンを置く。
// numbered の行番号は選択・コピーの対象にしない。
export function CodeBlock({ lines, numbered = false, copyLabel = "コマンドをコピー" }: Props)
{
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg bg-panel p-4 pr-14 font-mono text-sm leading-relaxed">
        {lines.map((line, i) => (
          <div key={i}>
            {numbered && <span className="mr-4 inline-block w-5 select-none text-right text-mute">{i + 1}</span>}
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
