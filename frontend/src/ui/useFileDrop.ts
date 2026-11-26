import { useState } from "react";
import type { DragEvent } from "react";

export interface FileDropState
{
  // ファイルを上に持ってきているあいだ true。
  readonly isDragging: boolean;
  // 置き場の要素に付ける。
  readonly handlers: {
    readonly onDragOver: (event: DragEvent) => void;
    readonly onDragLeave: (event: DragEvent) => void;
    readonly onDrop: (event: DragEvent) => void;
  };
}

// ファイルを置く場所の、ドラッグの受け付け。置いたら onFiles に渡す。
// 中の子要素に移っただけでは、離れたことにしない。
export function useFileDrop(onFiles: (files: readonly File[]) => void): FileDropState
{
  const [isDragging, setDragging] = useState(false);
  return {
    isDragging,
    handlers: {
      onDragOver: (event) => {
        event.preventDefault();
        setDragging(true);
      },
      onDragLeave: (event) => {
        if(!event.currentTarget.contains(event.relatedTarget as Node | null))
        {
          setDragging(false);
        }
      },
      onDrop: (event) => {
        event.preventDefault();
        setDragging(false);
        onFiles([...event.dataTransfer.files]);
      },
    },
  };
}
