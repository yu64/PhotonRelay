// ファイルの大きさの表示と、保存。

const UNITS = ["B", "KB", "MB", "GB"];

// 1024 ごとに単位を上げ、10 未満なら小数1桁まで出す（1.8 KB、96 KB）。
export function formatSize(bytes: number): string
{
  let value = bytes;
  let unit = 0;
  while(value >= 1024 && unit < UNITS.length - 1)
  {
    value /= 1024;
    unit++;
  }
  const text = (unit === 0 || value >= 10 ? String(Math.round(value)) : value.toFixed(1));
  return `${text} ${UNITS[unit]}`;
}

// バイト列を、名前を付けてダウンロードさせる。
export function saveBytes(name: string, data: Uint8Array<ArrayBuffer>): void
{
  const href = URL.createObjectURL(new Blob([data]));
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  // クリックで保存が始まってから手放す。すぐ手放すと保存できないブラウザがある。
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
