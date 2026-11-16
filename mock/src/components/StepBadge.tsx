type Props = {
  n: number;
};

// 手順の番号。手順を並べる画面はどこでもこれを使う。
export function StepBadge({ n }: Props)
{
  return (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs text-accent">
      {n}
    </span>
  );
}
