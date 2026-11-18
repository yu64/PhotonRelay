// base64 ⇄ Uint8Array。2次元コードがバイト列を運べないときに、hook 側で使う。

export function encode(bytes: Uint8Array): string
{
  let s = "";
  for(let i = 0; i < bytes.length; i++)
  {
    s += String.fromCharCode(bytes[i]);
  }
  return btoa(s);
}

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
