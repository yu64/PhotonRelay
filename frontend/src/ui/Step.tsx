import type { ReactNode } from "react";

interface Props
{
  // 手順の番号（1 から）。
  readonly n: number;
  readonly title: string;
  readonly children: ReactNode;
}

// 手順の1つ。手順を並べる画面はどこでもこれを使う。番号の丸と見出しを付ける。
export function Step({ n, title, children }: Props)
{
  return (
    <section>
      <h2 className="mb-3 flex items-start gap-2 text-[15px] font-medium">
        <span
          className={"inline-flex size-6 shrink-0 items-center justify-center rounded-full"
            + " bg-accent-soft text-xs text-accent"}
        >
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
