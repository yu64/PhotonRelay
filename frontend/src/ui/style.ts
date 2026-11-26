// 見た目の class をまとめる。部品ごとに書き分けず、ここから使う。

export type ButtonKind = "primary" | "secondary";

// ボタンの見た目。主ボタン（塗り）は1画面に1つまで。
// 塗りと枠線で高さがずれないよう、塗りにも透明の枠線を付ける。
export function buttonClass(kind: ButtonKind, isWide = false): string
{
  const base = "inline-flex items-center justify-center gap-1.5 rounded-lg border text-sm"
    + " font-medium disabled:cursor-not-allowed disabled:opacity-40";
  const size = (isWide ? "w-full py-2.5" : "px-4 py-2");
  const look = (
    kind === "primary"
      ? "border-transparent bg-accent text-white dark:text-neutral-900"
      : "border-line bg-panel text-ink"
  );
  return `${base} ${size} ${look}`;
}

// 使えない状態の薄さ。ボタン以外（選択肢など）もこれに揃える。
export const DISABLED_CLASS = "opacity-40";

// 小見出し（「速度」「カメラ」など）。
export const LABEL_CLASS = "mb-1.5 text-xs text-mute";

// アイコンだけの小さなボタン。
export const ICON_BUTTON_CLASS = "shrink-0 rounded-md border border-line bg-panel p-1.5 text-sub";

// 1行の入力欄。
export const INPUT_CLASS = "min-w-0 flex-1 rounded-lg border border-line bg-page px-3 py-2 text-sm disabled:opacity-40";
