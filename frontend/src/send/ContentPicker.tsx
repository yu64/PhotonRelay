import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { DragEvent } from "react";
import { IconFileText } from "@tabler/icons-react";
import { fromFile, fromText, MAX_SEND_LENGTH } from "@/send/SendContent";
import type { SendContent } from "@/send/SendContent";
import { formatSize } from "@/util/FileUtil";

interface Props
{
  readonly content: SendContent | null;
  readonly onPick: (content: SendContent) => void;
}

// 送るものを選ぶ場所。クリックかドラッグでファイルを、貼り付けでテキストかファイルを選ぶ。
// 2次元コードと同じ場所・同じ大きさに置く。送信中は出さないので、そのあいだは選び直せない。
export function ContentPicker({ content, onPick }: Props)
{
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const pick = (next: Promise<SendContent> | SendContent): void => {
    void Promise.resolve(next).then((picked) => {
      if(picked.bytes.length > MAX_SEND_LENGTH)
      {
        setError(`大きすぎます（上限は ${formatSize(MAX_SEND_LENGTH)}）`);
        return;
      }
      setError(null);
      onPick(picked);
    });
  };
  const onPasted = useEffectEvent((pasted: Promise<SendContent> | SendContent) => pick(pasted));
  // 貼り付けは画面のどこでも受ける。
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      const file = event.clipboardData?.files[0];
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if(file != null)
      {
        onPasted(fromFile(file));
      }
      else if(text !== "")
      {
        onPasted(fromText(text));
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
  const onDrop = (event: DragEvent): void => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if(file != null)
    {
      pick(fromFile(file));
    }
  };
  return (
    <button
      type="button"
      className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-mute/60 px-4 text-center text-sm text-sub"
      onClick={() => input.current?.click()}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      {(content == null ? <EmptyLabel /> : <PickedLabel content={content} />)}
      {error != null && <span className="text-xs text-ng">{error}</span>}
      <input
        ref={input}
        type="file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if(file != null)
          {
            pick(fromFile(file));
          }
          // 同じファイルを選び直しても onChange が来るよう、空にしておく。
          event.target.value = "";
        }}
      />
    </button>
  );
}

function EmptyLabel()
{
  return (
    <>
      <span>ファイルをドラッグ、またはクリックして選択</span>
      <span className="text-xs text-mute">テキストの貼り付けも可</span>
    </>
  );
}

interface PickedLabelProps
{
  readonly content: SendContent;
}

function PickedLabel({ content }: PickedLabelProps)
{
  return (
    <>
      <IconFileText
        size={40}
        className="text-mute"
      />
      <span className="font-medium text-ink">
        {(content.kind === "file" ? content.file.name : "貼り付けたテキスト")}
      </span>
      <span className="text-xs text-sub">クリックまたはドラッグで選び直す</span>
    </>
  );
}
