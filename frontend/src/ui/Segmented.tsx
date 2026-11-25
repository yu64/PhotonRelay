import { DISABLED_CLASS, LABEL_CLASS } from "@/ui/style";

export interface SegmentedOption<TValue extends string>
{
  readonly value: TValue;
  readonly label: string;
}

interface Props<TValue extends string>
{
  readonly label: string;
  readonly options: readonly SegmentedOption<TValue>[];
  readonly value: TValue;
  readonly onChange: (value: TValue) => void;
  readonly disabled?: boolean;
}

// 横並びの選択肢。disabled でも場所は残し、薄く出す。
export function Segmented<TValue extends string>(
  { label, options, value, onChange, disabled = false }: Props<TValue>
)
{
  return (
    <div className={(disabled ? DISABLED_CLASS : undefined)}>
      <p className={LABEL_CLASS}>{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex flex-wrap gap-1 rounded-lg bg-line/60 p-1"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            disabled={disabled}
            className={(
              option.value === value
                ? "rounded-md bg-panel px-3 py-1 text-sm text-ink shadow-sm"
                : "rounded-md px-3 py-1 text-sm text-sub"
            )}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
