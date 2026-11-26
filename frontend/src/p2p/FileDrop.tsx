import { useRef } from "react";
import { dropZoneClass } from "@/ui/style";
import { useFileDrop } from "@/ui/useFileDrop";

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
  const drop = useFileDrop(onFiles);
  return (
    <button
      type="button"
      className={dropZoneClass(drop.isDragging)}
      onClick={() => input.current?.click()}
      {...drop.handlers}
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
