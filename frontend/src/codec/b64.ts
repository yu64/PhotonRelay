// base64 ⇄ Uint8Array。QR の中身は base64(frame) の ASCII 文字列で運ぶ
// （生バイトの QR 格納はライブラリ都合で不安定なため、設計書 §9 のとおり base64）。

export function bytesToB64(bytes: Uint8Array): string
{
  let s = "";
  for(let i = 0; i < bytes.length; i++)
  {
    s += String.fromCharCode(bytes[i]);
  }
  return btoa(s);
}

export function b64ToBytes(str: string): Uint8Array
{
  const bin = atob(str);
  const a = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++)
  {
    a[i] = bin.charCodeAt(i);
  }
  return a;
}
