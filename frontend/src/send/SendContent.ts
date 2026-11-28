import type { FileContent } from "photon";

// 送るもの。ファイルか、貼り付けたテキスト。
// bytes は SHA-256 を出すためのもので、送るときの本体とは別。
// ファイルは中身、テキストは UTF-8。
export type SendContent =
  | { readonly kind: "file"; readonly file: FileContent; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly kind: "text"; readonly text: string; readonly bytes: Uint8Array<ArrayBuffer> };

export async function fromFile(file: File): Promise<SendContent>
{
  const data = new Uint8Array(await file.arrayBuffer());
  return { kind: "file", file: { name: file.name, data }, bytes: data };
}

export function fromText(text: string): SendContent
{
  return { kind: "text", text, bytes: new TextEncoder().encode(text) };
}
