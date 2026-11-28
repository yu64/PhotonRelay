import { useEffect, useEffectEvent } from "react";
import { IconFileText } from "@tabler/icons-react";
// 送れる大きさの上限は photon-core にある（Python の送信と同じ値にするため。parity/ で照らす）
import { MAX_SEND_LENGTH } from "photon";
import { fromFile, fromText } from "@/send/SendContent";
import type { SendContent } from "@/send/SendContent";
import { DropZone } from "@/ui/DropZone";
import { formatSize } from "@/util/FileUtil";

interface Props
{
  readonly content: SendContent | null;
  readonly onPick: (content: SendContent) => void;
  // 選べなかったわけ。選べたら null。置き場の中ではなく、ボタンの下に出してもらう。
  readonly onError: (message: string | null) => void;
}

// 送るものを選ぶ場所。クリックかドラッグでファイルを、貼り付けでテキストかファイルを選ぶ。
// 2次元コードと同じ場所・同じ大きさに置く。送信中は出さないので、そのあいだは選び直せない。
export function ContentPicker({ content, onPick, onError }: Props)
{
  const pick = (next: Promise<SendContent> | SendContent): void => {
    void Promise.resolve(next).then((picked) => {
      if(picked.bytes.length > MAX_SEND_LENGTH)
      {
        onError(`大きすぎます（上限は ${formatSize(MAX_SEND_LENGTH)}）`);
        return;
      }
      onError(null);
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
  return (
    <DropZone
      onFiles={(files) => {
        const file = files[0];
        if(file != null)
        {
          pick(fromFile(file));
        }
      }}
    >
      {(content == null ? <EmptyLabel /> : <PickedLabel content={content} />)}
    </DropZone>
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
