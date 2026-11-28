import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { IconDownload, IconFile, IconFileText, IconPhoto, IconSend } from "@tabler/icons-react";
import { SVG_TYPE, toImageType, toText } from "@/received/Received";
import type { Received, ReceivedKind } from "@/received/Received";
import { CopyButton } from "@/ui/CopyButton";
import { HashText } from "@/ui/HashText";
import { buttonClass, ICON_BUTTON_CLASS } from "@/ui/style";
import { formatSize, saveBytes } from "@/util/FileUtil";

interface Props
{
  // 上が最新。
  readonly items: readonly Received[];
  // P2P でつながっているときだけ渡す。渡すと、1件ずつ「P2Pで送る」を出す。
  readonly onSend?: (item: Received) => void;
}

// 中身を見せる文字数。長いものは先頭だけ。
const PREVIEW_LENGTH = 300;

// String.fromCharCode に一度に渡す数。多すぎると引数の上限を超える。
const DATA_URL_CHUNK = 0x8000;

const KIND_ICON = {
  text: IconFileText,
  image: IconPhoto,
  other: IconFile,
} as const;

// 受け取ったものの一覧。QR でも P2P でも同じ部品を使う（中身の一覧は別）。
// 最新の1件は中身とハッシュ値を見せ、2件以上あれば「すべて保存」を出す。
export function ReceivedList({ items, onSend }: Props)
{
  const [latest, ...rest] = items;
  if(latest == null)
  {
    return null;
  }
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-mute">受信したもの</p>
        {items.length >= 2 && (
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={() => {
              for(const item of items)
              {
                saveBytes(item.name, item.data);
              }
            }}
          >
            <IconDownload size={16} />
            すべて保存
          </button>
        )}
      </div>
      <LatestCard
        item={latest}
        onSend={onSend}
      />
      <ul>
        {rest.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-2 border-t border-line py-2 text-sm first:border-t-0"
          >
            <KindIcon kind={item.kind} />
            <span className="min-w-0 flex-1 truncate">{item.name}</span>
            <span className="text-xs text-mute">{describe(item)}</span>
            <SaveIconButton item={item} />
            {onSend != null && (
              <SendIconButton
                item={item}
                onSend={onSend}
              />
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-mute">ページを閉じると消えます</p>
    </div>
  );
}

interface ItemProps
{
  readonly item: Received;
}

interface SendableProps
{
  readonly item: Received;
  readonly onSend?: (item: Received) => void;
}

function LatestCard({ item, onSend }: SendableProps)
{
  const text = (item.kind === "text" ? toText(item.data) : null);
  return (
    <div className="mb-2 rounded-lg border border-ok/40 bg-ok-soft p-3 text-sm">
      <div className="flex justify-between gap-3">
        <span className="min-w-0 truncate font-medium text-ok">{item.name}</span>
        <span className="shrink-0 text-xs text-ok">{describe(item)}</span>
      </div>
      <Preview>
        {(item.kind === "image" ? <ImagePreview item={item} /> : null)}
        {(text != null ? <TextPreview text={text} /> : null)}
      </Preview>
      <HashText hex={item.sha256} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass("secondary")}
          onClick={() => saveBytes(item.name, item.data)}
        >
          <IconDownload size={16} />
          保存
        </button>
        {text != null && (
          <CopyButton
            text={text}
            label="中身をコピー"
          />
        )}
        {onSend != null && (
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={() => onSend(item)}
          >
            <IconSend size={16} />
            P2Pで送る
          </button>
        )}
      </div>
    </div>
  );
}

interface PreviewProps
{
  readonly children: ReactNode;
}

function Preview({ children }: PreviewProps)
{
  return <div className="my-2 empty:hidden">{children}</div>;
}

interface TextPreviewProps
{
  readonly text: string;
}

function TextPreview({ text }: TextPreviewProps)
{
  const shown = (text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text);
  return (
    <pre
      className={"max-h-40 overflow-hidden rounded-md bg-panel p-2 text-xs leading-relaxed"
        + " whitespace-pre-wrap break-all text-sub"}
    >
      {shown}
    </pre>
  );
}

function ImagePreview({ item }: ItemProps)
{
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    // 型を付ける。SVG は型が無いと img に映らない。
    const type = toImageType(item.name) ?? "";
    // SVG だけは data: URL で見せる。blob URL はアプリと同じオリジンなので、
    // 「新しいタブで画像を開く」で開くと、相手が作った SVG のスクリプトがアプリのオリジンで動く。
    // data: URL は新しいタブで開いても、アプリとは別のオリジンになる。
    if(type === SVG_TYPE)
    {
      setHref(toDataUrl(type, item.data));
      return undefined;
    }
    const created = URL.createObjectURL(new Blob([item.data], { type }));
    setHref(created);
    return () => URL.revokeObjectURL(created);
  }, [item.data, item.name]);
  if(href == null)
  {
    return null;
  }
  return (
    <img
      src={href}
      alt={item.name}
      className="max-h-40 rounded-md bg-panel object-contain"
    />
  );
}

// バイト列を data: URL にする。
function toDataUrl(type: string, data: Uint8Array): string
{
  let binary = "";
  for(let i = 0; i < data.length; i += DATA_URL_CHUNK)
  {
    binary += String.fromCharCode(...data.subarray(i, i + DATA_URL_CHUNK));
  }
  return `data:${type};base64,${btoa(binary)}`;
}

function SaveIconButton({ item }: ItemProps)
{
  const label = `${item.name} を保存`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={ICON_BUTTON_CLASS}
      onClick={() => saveBytes(item.name, item.data)}
    >
      <IconDownload size={16} />
    </button>
  );
}

interface SendIconButtonProps
{
  readonly item: Received;
  readonly onSend: (item: Received) => void;
}

function SendIconButton({ item, onSend }: SendIconButtonProps)
{
  const label = `${item.name} をP2Pで送る`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={ICON_BUTTON_CLASS}
      onClick={() => onSend(item)}
    >
      <IconSend size={16} />
    </button>
  );
}

interface KindIconProps
{
  readonly kind: ReceivedKind;
}

function KindIcon({ kind }: KindIconProps)
{
  const Icon = KIND_ICON[kind];
  return (
    <Icon
      size={18}
      className="shrink-0 text-mute"
    />
  );
}

// 大きさと受け取った時刻（1.8 KB · 14:32）。
function describe(item: Received): string
{
  const time = item.receivedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${formatSize(item.data.length)} · ${time}`;
}
