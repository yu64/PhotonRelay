// 見た目の class をまとめる。部品ごとに書き分けず、ここから使う。

// 押せるものの反応。どの部品もこれを付ける。
// ホバーで少し、押しているあいだはもう少し色を変える（色は部品ごとに HOVER_CLASS などで選ぶ）。
// キーボードで選んだときは枠を出す。色の変わり目は短く滑らかにする。
export const PRESSABLE_CLASS = "transition-colors duration-100"
  + " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// 白や地の色の上に置く、押せるもの（枠線のボタン、アイコンのボタン、メニューの項目など）の反応。
// 使えないときは変えない。
export const HOVER_CLASS = "enabled:hover:bg-line/50 enabled:active:bg-line";

export type ButtonKind = "primary" | "secondary";

// ボタンの見た目。主ボタン（塗り）は1画面に1つまで。
// 塗りと枠線で高さがずれないよう、塗りにも透明の枠線を付ける。
// 塗りはホバーで明るく、押しているあいだは暗くする（ダークモードでも同じ向きに見える）。
export function buttonClass(kind: ButtonKind, isWide = false): string
{
  const base = "inline-flex items-center justify-center gap-1.5 rounded-lg border text-sm"
    + " font-medium disabled:cursor-not-allowed disabled:opacity-40";
  const size = (isWide ? "w-full py-2.5" : "px-4 py-2");
  const look = (kind === "primary" ? PRIMARY_LOOK : SECONDARY_LOOK);
  return `${base} ${size} ${PRESSABLE_CLASS} ${look}`;
}

const PRIMARY_LOOK = "border-transparent bg-accent text-white dark:text-neutral-900"
  + " enabled:hover:brightness-110 enabled:active:brightness-90";

const SECONDARY_LOOK = `border-line bg-panel text-ink ${HOVER_CLASS}`;

// 使えない状態の薄さ。ボタン以外（選択肢など）もこれに揃える。
export const DISABLED_CLASS = "opacity-40";

// 小見出し（「速度」「カメラ」など）。
export const LABEL_CLASS = "mb-1.5 text-xs text-mute";

// アイコンだけの小さなボタン。ホバーでアイコンの色も濃くする。
export const ICON_BUTTON_CLASS = "shrink-0 rounded-md border border-line bg-panel p-1.5 text-sub"
  + ` enabled:hover:text-ink ${HOVER_CLASS} ${PRESSABLE_CLASS}`;

// 小さな枠付きの札（カメラの名前など）。押せるものに使うときは、反応の class を足す。
export const CHIP_CLASS = "rounded-md border border-line bg-panel px-2 py-1 text-xs text-sub";

// 1行の入力欄。
export const INPUT_CLASS = "min-w-0 flex-1 rounded-lg border border-line bg-page px-3 py-2 text-sm"
  + " transition-colors enabled:hover:border-mute focus:border-accent focus:outline-none"
  + " disabled:opacity-40";

// ファイルを置く場所（クリックで選ぶ、ドラッグで置く）。isDragging はファイルを上に持ってきているあいだ。
export function dropZoneClass(isDragging: boolean): string
{
  const base = "flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border"
    + ` border-dashed px-4 text-center text-sm ${PRESSABLE_CLASS}`;
  const look = (
    isDragging
      ? "border-accent bg-accent-soft text-ink"
      : "border-mute/60 text-sub hover:border-accent hover:bg-accent-soft/40 hover:text-ink"
        + " active:bg-accent-soft"
  );
  return `${base} ${look}`;
}
