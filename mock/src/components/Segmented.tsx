import { disabledClass, labelClass } from "../ui";

type Props = {
  label: string;
  options: readonly string[];
  value: string;
  disabled?: boolean;
  hrefs?: readonly string[];
};

// 横並びの選択肢（モックなので見た目だけ）。disabled でも場所は残し、薄く出す。
// href を渡すと各選択肢がリンクになる（モックで状態を切り替えるため）。
export function Segmented({ label, options, value, disabled = false, hrefs }: Props)
{
  return (
    <div className={(disabled ? disabledClass : undefined)}>
      <p className={labelClass}>{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        aria-disabled={disabled}
        className="inline-flex flex-wrap gap-1 rounded-lg bg-line/60 p-1"
      >
        {options.map((o, i) => (
          <a
            key={o}
            href={hrefs?.[i]}
            role="radio"
            aria-checked={o === value}
            className={(
              o === value
                ? "rounded-md bg-panel px-3 py-1 text-sm text-ink shadow-sm"
                : "rounded-md px-3 py-1 text-sm text-sub"
            )}
          >
            {o}
          </a>
        ))}
      </div>
    </div>
  );
}
