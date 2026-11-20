import { prepareZXingModule, readBarcodes, type ZXingModuleOverrides } from "zxing-wasm/reader";
import type { CodeFormat, Detected, SvgImage } from "photon-core";
import { encodeModules, type QrEcc } from "photon-qr/QrModules";

export interface QrCodeFormatOptions
{
  // zxing-wasm の zxing_reader.wasm の URL。zxing-wasm は既定のままだと CDN へ取りに行き、オフラインで読めないので、必ずもらう。
  // Vite なら import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url" で取れる。
  readonly wasmUrl: string;
  // 誤り訂正の強さ。既定は Python 版（photonrelay/qrio.py）と同じ M。
  readonly ecc?: QrEcc;
}

// QR。qrcode-generator と zxing-wasm を使うのは、このパッケージの中だけ。
// draw は QR の周りの余白（4マス）も SVG に含め、shape-rendering="crispEdges" を付ける。
// detect はバイト列をそのまま受け取るため zxing-wasm を直接使う（ブラウザ標準の BarcodeDetector は文字列しか返さない）。
// 1回作って使い回す（作り直すと、useSender が createCodes をやり直し、送信が別のものになる）。
// zxing-wasm の wasm はライブラリ全体で1つなので、wasmUrl の違う QrCodeFormat を交互に使うと、そのたびに読み直しになる。
export class QrCodeFormat implements CodeFormat
{
  // 誤り訂正の強さ。強いほど汚れに強いが、1枚に入る量は減る。
  readonly ecc: QrEcc;
  private readonly overrides: ZXingModuleOverrides;

  constructor(options: QrCodeFormatOptions)
  {
    this.ecc = options.ecc ?? "M";
    const wasmUrl = options.wasmUrl;
    this.overrides = {
      locateFile: (path, prefix) => path.endsWith(".wasm") ? wasmUrl : prefix + path,
    };
  }

  draw(data: Uint8Array): SvgImage
  {
    const modules = encodeModules(data, this.ecc);
    const size = modules.length + MARGIN * 2;
    const dark: string[] = [];
    modules.forEach((line, row) =>
    {
      line.forEach((isDark, col) =>
      {
        if(isDark)
        {
          dark.push(`M${col + MARGIN} ${row + MARGIN}h1v1h-1z`);
        }
      });
    });
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`
      + `<rect width="${size}" height="${size}" fill="#fff"/>`
      + `<path d="${dark.join("")}" fill="#000"/>`
      + `</svg>`;
    return { markup };
  }

  async detect(src: ImageBitmapSource): Promise<readonly Detected[]>
  {
    prepareZXingModule({ overrides: this.overrides, equalityFn: isSameWasm });
    const results = await readBarcodes(await toImageData(src), { formats: ["QRCode"] });
    return results.map((result) => ({
      data: result.bytes,
      box: [result.position.topLeft, result.position.topRight, result.position.bottomRight, result.position.bottomLeft],
    }));
  }
}

// QR の決まりの余白（クワイエットゾーン）。
const MARGIN = 4;

// zxing-wasm は既定では overrides を浅く比べるので、インスタンスごとに locateFile が違うと、同じ URL でも wasm を読み直す。
// wasm の URL どうしを比べ、同じなら読み直さない。
function isSameWasm(cached: ZXingModuleOverrides, next: ZXingModuleOverrides): boolean
{
  return cached.locateFile?.(WASM_FILE, "") === next.locateFile?.(WASM_FILE, "");
}

const WASM_FILE = "zxing_reader.wasm";

// zxing-wasm に渡すため、画素を取り出す。ImageData はそのまま使う。
async function toImageData(src: ImageBitmapSource): Promise<ImageData>
{
  if(isImageData(src))
  {
    return src;
  }
  const bitmap = await createImageBitmap(src);
  try
  {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    // カメラの毎フレームで画素を読み出すので、読み出し向けにする。
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if(context === null)
    {
      throw new Error("OffscreenCanvas の 2d が使えない");
    }
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  }
  finally
  {
    bitmap.close();
  }
}

// ImageData の無い環境（Node のテスト）でも見分けられるよう、形で見る。zxing-wasm も同じ見方をする。
function isImageData(src: ImageBitmapSource): src is ImageData
{
  return "data" in src && "width" in src && "height" in src;
}
