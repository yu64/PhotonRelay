// QR のモジュール（マス）の並びを作る処理をまとめるファイル。
import qrcode from "qrcode-generator";

// QR の誤り訂正の強さ。強いほど汚れに強いが、1枚に入る量は減る。
export type QrEcc = "L" | "M" | "Q" | "H";

// 英数字モードで使える文字。
const ALPHANUMERIC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

// バイト列を QR のマス目にする。true が黒。周りの余白は含まない。
// バイト列はそのまま入れる。
// 英数字モードの文字だけ（FRAME の封書の base45 など）なら英数字モード、
// それ以外（URL など）はバイトモードにする。
// 英数字モードは 1 文字 5.5 ビットなので、バイトモードの 8 ビットより多く入る。
// 型番号は入る量から自動で選ぶ。入りきらないときは投げる。
// 空のバイト列も描けるが、zxing-wasm はそれを読まない。
// 今の封筒は空のものを出さない。
export function encodeModules(data: Uint8Array, ecc: QrEcc): boolean[][]
{
  const qr = qrcode(0, ecc);
  // qrcode-generator は文字列を受け取るので、1 バイトを 1 文字にして渡す。
  // バイトモードでは、文字コードの下位 8 ビットがそのまま入る。
  const text = Array.from(data, (byte) => String.fromCharCode(byte)).join("");
  const isAlphanumeric = [...text].every((c) => ALPHANUMERIC.includes(c));
  qr.addData(text, (isAlphanumeric ? "Alphanumeric" : "Byte"));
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
