// 光学転送の封筒: [nameLen(2B, ビッグエンディアン)][name(UTF-8)][data]。
// 拡張子込みのファイル名をデータと一緒に運び、受信側が元の名前で保存できるようにする。
// 名前なし（テキスト送信など）は nameLen=0。

export function wrap(name: string, data: Uint8Array): Uint8Array
{
  const nameBytes = new TextEncoder().encode(name);
  const out = new Uint8Array(2 + nameBytes.length + data.length);
  new DataView(out.buffer).setUint16(0, nameBytes.length, false);
  out.set(nameBytes, 2);
  out.set(data, 2 + nameBytes.length);
  return out;
}

export function unwrap(bytes: Uint8Array): { name: string; data: Uint8Array }
{
  if(bytes.length < 2)
  {
    return { name: "", data: bytes };
  }
  const nameLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint16(0, false);
  const end = Math.min(2 + nameLen, bytes.length);
  const name = new TextDecoder().decode(bytes.subarray(2, end));
  return { name, data: bytes.slice(end) };
}
