// base64 ⇄ Uint8Array。
// URL に入れるときは、記号を URL で使える形にした base64url を使う。

export function encode(bytes: Uint8Array): string
{
  let s = "";
  for(let i = 0; i < bytes.length; i++)
  {
    s += String.fromCharCode(bytes[i]);
  }
  return btoa(s);
}

// base64 を戻す。戻せないときは例外を投げる。
export function decode(str: string): Uint8Array
{
  const bin = atob(str);
  const a = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++)
  {
    a[i] = bin.charCodeAt(i);
  }
  return a;
}

// base64url（+ を -、/ を _ にし、末尾の = を省く）。
export function encodeUrl(bytes: Uint8Array): string
{
  return encode(bytes)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

// base64url を戻す。使えない文字が入っているなどで戻せないときは null。
export function decodeUrl(text: string): Uint8Array | null
{
  if(!/^[A-Za-z0-9_-]*$/.test(text))
  {
    return null;
  }
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const padding = "=".repeat((4 - text.length % 4) % 4);
  try
  {
    return decode(base64 + padding);
  }
  catch
  {
    return null;
  }
}
