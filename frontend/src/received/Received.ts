import type { Sha256Hex } from "@/util/HashUtil";

// 受け取ったもの1件。ページを閉じると消える（メモリだけに置く）。
export interface Received
{
  // 一覧の key。受け取った順に振る。
  readonly id: number;
  readonly kind: ReceivedKind;
  // ファイルは送られてきた名前。テキストは保存するときの名前。
  readonly name: string;
  readonly data: Uint8Array<ArrayBuffer>;
  // 計算できなかったときは SHA256_UNAVAILABLE（それでも受け取ったものは捨てない）。
  readonly sha256: Sha256Hex;
  readonly receivedAt: Date;
}

// 見せ方の違い。text は中身を読める、image は絵、other はそれ以外。
// 貼り付けたテキストも text。
export type ReceivedKind = "text" | "image" | "other";

export const SVG_TYPE = "image/svg+xml";

// 絵として見せる拡張子と、その MIME タイプ。
// SVG はブラウザが中身から判別しないので、Blob に型を付けないと img に映らない。
const IMAGE_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: SVG_TYPE,
};

// 名前の拡張子と中身から見せ方を決める。
export function toReceivedKind(name: string, data: Uint8Array): ReceivedKind
{
  if(toImageType(name) != null)
  {
    return "image";
  }
  return (toText(data) != null ? "text" : "other");
}

// 名前の拡張子が絵なら、その MIME タイプ。絵でなければ null。
export function toImageType(name: string): string | null
{
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return (Object.hasOwn(IMAGE_TYPES, extension) ? IMAGE_TYPES[extension] : null);
}

// UTF-8 として読めれば、その文字列。読めなければ null。
export function toText(data: Uint8Array): string | null
{
  try
  {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  }
  catch
  {
    return null;
  }
}
