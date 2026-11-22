// photon-core のテストで使う、バイト列と16進の文字の変換。

export function hexToBytes(h: string): Uint8Array<ArrayBuffer>
{
  const a = new Uint8Array(h.length / 2);
  for(let i = 0; i < a.length; i++)
  {
    a[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  }
  return a;
}

export function bytesToHex(b: Uint8Array): string
{
  let s = "";
  for(let i = 0; i < b.length; i++)
  {
    s += b[i].toString(16).padStart(2, "0");
  }
  return s;
}
