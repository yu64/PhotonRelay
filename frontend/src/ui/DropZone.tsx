import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { dropZoneClass } from "@/ui/style";

interface Props
{
  readonly onFiles: (files: readonly File[]) => void;
  // いくつも選べるか。
  readonly multiple?: boolean;
  // 中に出す案内。
  readonly children: ReactNode;
}

// ファイルを置く場所。クリックで選び、ドラッグで置く。Stage いっぱいに広がる。
// 点線の枠はこれだけに使う（置ける所だと分かるように）。
// 選ぶための input は、ボタンの中に入れられないので（HTML で許されない）、横に置いて隠す。
export function DropZone({ onFiles, multiple = false, children }: Props)
{
  const input = useRef<HTMLInputElement>(null);
  const [isDragging, setDragging] = useState(false);
  return (
    <div className="h-full">
      <button
        type="button"
        className={dropZoneClass(isDragging)}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          // 中の子要素に移っただけでは、離れたことにしない。
          if(!event.currentTarget.contains(event.relatedTarget as Node | null))
          {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          onFiles([...event.dataTransfer.files]);
        }}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // 同じファイルを選び直しても onChange が来るよう、空にしておく。
          event.target.value = "";
        }}
      />
    </div>
  );
}
