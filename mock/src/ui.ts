// ボタンの見た目はここだけで決める。主ボタン（塗り）は1画面に1つまで。
// 塗りと枠線で高さがずれないよう、塗りにも透明の枠線を付ける。
export type ButtonKind = "primary" | "secondary";

export function buttonClass(kind: ButtonKind, wide = false): string
{
  const base = "inline-flex items-center justify-center gap-1.5 rounded-lg border text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40";
  const size = (wide ? "w-full py-2.5" : "px-4 py-2");
  const look = (
    kind === "primary"
      ? "border-transparent bg-accent text-white dark:text-neutral-900"
      : "border-line bg-panel text-ink"
  );
  return `${base} ${size} ${look}`;
}

// 使えない状態の薄さ。ボタン以外（選択肢・入力欄など）もこれに揃える。
export const disabledClass = "opacity-40";

// 小見出し（「速度」「カメラ」など）。
export const labelClass = "mb-1.5 text-xs text-mute";

// 入力欄。高さは横に並ぶボタン（buttonClass）と揃える。
export const inputClass = "min-w-0 flex-1 rounded-lg border border-line bg-page px-3 py-2 text-sm disabled:opacity-40";
