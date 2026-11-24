// QR のモジュール（マス）の並びを作る処理をまとめるファイル。
import qrcode from "qrcode-generator";
import * as Base45 from "photon-qr/Base45";

// QR の誤り訂正の強さ。強いほど汚れに強いが、1枚に入る量は減る。
export type QrEcc = "L" | "M" | "Q" | "H";

// バイト列を QR のマス目にする。true が黒。周りの余白は含まない。
// バイト列は base45 にして、英数字モードで入れる（理由は Base45.ts）。
// 型番号は入る量から自動で選ぶ。入りきらないときは投げる。
// 空のバイト列も描けるが、zxing-wasm はそれを読まない。
// 今の封筒は空のものを出さない。
export function encodeModules(data: Uint8Array, ecc: QrEcc): boolean[][]
{
  const qr = qrcode(0, ecc);
  qr.addData(Base45.encode(data), "Alphanumeric");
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
