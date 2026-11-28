import { useEffect, useEffectEvent, useRef, useState } from "react";
import { IconClipboardText, IconFileText } from "@tabler/icons-react";
// 送れる大きさの上限は photon-core にある（Python の送信と同じ値にするため。parity/ で照らす）
import { MAX_SEND_LENGTH } from "photon";
import { fromFile, fromText } from "@/send/SendContent";
import type { SendContent } from "@/send/SendContent";
import { DropZone } from "@/ui/DropZone";
import { buttonClass, INPUT_CLASS } from "@/ui/style";
import { formatSize } from "@/util/FileUtil";

const TOO_LARGE_MESSAGE = `大きすぎます（上限は ${formatSize(MAX_SEND_LENGTH)}）`;
const UNREADABLE_MESSAGE = "読み込めませんでした（フォルダーは送れません）";

interface Props
{
  readonly content: SendContent | null;
  readonly onPick: (content: SendContent) => void;
  // 選べなかったわけ。選べたら null。置き場の中ではなく、ボタンの下に出してもらう。
  readonly onError: (message: string | null) => void;
}

// 送るものを選ぶ場所。クリックかドラッグでファイルを、貼り付けでテキストかファイルを選ぶ。
// 2次元コードと同じ場所・同じ大きさに置く。送信中は出さないので、そのあいだは選び直せない。
// スマホは、編集できる所にフォーカスが無いと貼り付けのメニューを出さず、画面への貼り付けが起きない。
// なので置き場の下に「テキストを貼り付け」のボタンを置き、クリップボードを読む。
// 読めない端末や、読ませてもらえないときは、テキストを入れる欄を出す。
// ボタンと欄は、置き場（ボタン）の中には入れられないので（HTML で許されない）、Stage の中で置き場の下に置く。
export function ContentPicker({ content, onPick, onError }: Props)
{
  // テキストを入れる欄を出しているか。一度出したら、打ちかけを消さないよう出したままにする。
  const [isTyping, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const pick = (next: Promise<SendContent> | SendContent): void => {
    void Promise.resolve(next).then(
      (picked) => {
        if(picked.bytes.length > MAX_SEND_LENGTH)
        {
          onError(TOO_LARGE_MESSAGE);
          return;
        }
        onError(null);
        onPick(picked);
      },
      // フォルダーや、選んだあとに消えたファイルなどは、読もうとすると reject する。
      () => onError(UNREADABLE_MESSAGE)
    );
  };
  // ファイルは、読む前に大きさを見る。大きいものを丸ごと読むと、メモリが足りずにタブが落ちるため。
  const pickFile = (file: File): void => {
    if(file.size > MAX_SEND_LENGTH)
    {
      onError(TOO_LARGE_MESSAGE);
      return;
    }
    pick(fromFile(file));
  };
  const onPasted = useEffectEvent((pasted: Promise<SendContent> | SendContent) => pick(pasted));
  const onPastedFile = useEffectEvent((file: File) => pickFile(file));
  // クリップボードのテキストを読んで選ぶ。読めなければ、テキストを入れる欄を出す。
  const pasteFromClipboard = (): void => {
    const readText = navigator.clipboard?.readText?.bind(navigator.clipboard);
    if(readText == null)
    {
      setTyping(true);
      return;
    }
    void readText().then(
      (text) => {
        if(text === "")
        {
          setTyping(true);
          return;
        }
        pick(fromText(text));
      },
      () => setTyping(true)
    );
  };
  // 欄を出したら、すぐ打てる・貼り付けられるようにする。
  useEffect(() => {
    if(isTyping)
    {
      area.current?.focus();
    }
  }, [isTyping]);
  // 貼り付けは画面のどこでも受ける。
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      // テキストを入れる欄への貼り付けは、欄の中身として選ぶので、ここでは受けない。
      if(event.target === area.current)
      {
        return;
      }
      const file = event.clipboardData?.files[0];
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if(file != null)
      {
        onPastedFile(file);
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
    <div className="flex h-full flex-col gap-2">
      <div className="min-h-0 flex-1">
        <DropZone
          onFiles={(files) => {
            const file = files[0];
            if(file != null)
            {
              pickFile(file);
            }
          }}
        >
          {(content == null ? <EmptyLabel /> : <PickedLabel content={content} />)}
        </DropZone>
      </div>
      {(
        isTyping
          ? (
            // INPUT_CLASS の flex-1 で置き場と高さを分け合わないよう、div で包む。
            <div>
              <textarea
                ref={area}
                rows={3}
                aria-label="送るテキスト"
                placeholder="送るテキストを入力、または貼り付け"
                className={`block w-full resize-none ${INPUT_CLASS}`}
                value={typed}
                onChange={(event) => {
                  const text = event.target.value;
                  setTyped(text);
                  if(text !== "")
                  {
                    pick(fromText(text));
                  }
                }}
              />
            </div>
          )
          : (
            <button
              type="button"
              className={buttonClass("secondary", true)}
              onClick={pasteFromClipboard}
            >
              <IconClipboardText size={16} />
              テキストを貼り付け
            </button>
          )
      )}
    </div>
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
