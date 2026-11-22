// QR のモジュール（マス）の並びを作る処理をまとめるファイル。
import qrcode from "qrcode-generator";

// QR の誤り訂正の強さ。強いほど汚れに強いが、1枚に入る量は減る。
export type QrEcc = "L" | "M" | "Q" | "H";

// バイト列を QR のマス目にする。true が黒。周りの余白は含まない。
// 型番号は入る量から自動で選ぶ。入りきらないときは投げる。
// 空のバイト列も描けるが、zxing-wasm はそれを読まない。
// 今の封筒は空のものを出さない。
export function encodeModules(data: Uint8Array, ecc: QrEcc): boolean[][]
{
  const qr = qrcode(0, ecc);
  // Byte モードは文字ごとに下位8ビットを取る。
  // なので、1バイトを1文字にして渡せばそのまま入る。
  // この変換は qrcode.stringToBytes（ライブラリ全体で1つ）が行う。
  // qrcode_UTF8.js を読み込むと差し替わり、0x80 以上が壊れるので読み込まない。
  qr.addData(toBinaryString(data), "Byte");
  try
  {
    qr.make();
  }
  catch(e)
  {
    // qrcode-generator は Error ではなく文字列を投げる。
    // スタックが残るよう Error に包み、元のメッセージは後ろに付ける。
    // この使い方で起きるのは、入りきらないとき（code length overflow）だけ。
    throw new Error(
      `QR にできない（${data.length} バイト、誤り訂正 ${ecc}）: ${String(e)}`,
      { cause: e }
    );
  }
  const n = qr.getModuleCount();
  const modules: boolean[][] = [];
  for(let row = 0; row < n; row++)
  {
    const line: boolean[] = [];
    for(let col = 0; col < n; col++)
    {
      line.push(qr.isDark(row, col));
    }
    modules.push(line);
  }
  return modules;
}

function toBinaryString(data: Uint8Array): string
{
  let text = "";
  for(const byte of data)
  {
    text += String.fromCharCode(byte);
  }
  return text;
}
