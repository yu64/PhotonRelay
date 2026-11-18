import type { CodeFormat } from "photon-core";

// QR。qrcode-generator と zxing-wasm を使うのは、このパッケージの中だけ。
// draw は QR の周りの余白（4マス）も SVG に含め、shape-rendering="crispEdges" を付ける。
// detect はバイト列をそのまま受け取るため zxing-wasm を直接使う（ブラウザ標準の BarcodeDetector は文字列しか返さない）。
export const QrCodeFormat: CodeFormat = {
  draw(_data)
  {
    throw new Error("未実装");
  },
  async detect(_src)
  {
    throw new Error("未実装");
  },
};
