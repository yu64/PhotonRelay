import { useRef } from "react";
import type { DragEvent } from "react";

interface Props
{
  readonly onFiles: (files: readonly File[]) => void;
  // 置いたものをいま送っているなら、その案内。
  readonly note?: string;
}

// P2P で送るファイルの置き場。クリックかドラッグで選び、何個でも続けて置ける。
// 2次元コードと同じ場所・同じ大きさに置く。
export function FileDrop({ onFiles, note }: Props)
{
  const input = useRef<HTMLInputElement>(null);
  const onDrop = (event: DragEvent): void => {
    event.preventDefault();
    onFiles([...event.dataTransfer.files]);
  };
  return (
    <button
      type="button"
      className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-mute/60 px-4 text-center text-sm text-sub"
      onClick={() => input.current?.click()}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <span>送るファイルをドラッグ、またはクリックして選択</span>
      <span className="text-xs text-mute">{note ?? "いくつでも続けて送れます"}</span>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // 同じファイルを選び直しても onChange が来るよう、空にしておく。
          event.target.value = "";
        }}
      />
    </button>
  );
}
