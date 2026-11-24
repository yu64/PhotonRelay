import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import type { ZXingModuleOverrides } from "zxing-wasm/reader";
import type { CodeFormat, Detected, SvgImage } from "photon-core";
import * as Base45 from "photon-qr/Base45";
import { encodeModules } from "photon-qr/QrModules";
import type { QrEcc } from "photon-qr/QrModules";

export interface QrCodeFormatConfig
{
  // zxing-wasm の zxing_reader.wasm の URL。
  // zxing-wasm は既定のままだと CDN へ取りに行き、オフラインで読めない。
  // なので、必ずもらう。
  // Vite なら import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url" で取れる。
  readonly wasmUrl: string;
  // 誤り訂正の強さ。既定は Python 版（photonrelay/qrio.py）と同じ M。
  readonly ecc?: QrEcc;
}

// detect で画素を取り出すキャンバスと、その 2d の描き手。
interface Pixels
{
  readonly canvas: OffscreenCanvas;
  readonly context: OffscreenCanvasRenderingContext2D;
}

// QR の決まりの余白（クワイエットゾーン）。
const MARGIN = 4;

const WASM_FILE = "zxing_reader.wasm";

// QR。qrcode-generator と zxing-wasm を使うのは、このパッケージの中だけ。
// draw は QR の周りの余白（4マス）も SVG に含める。
// shape-rendering="crispEdges" も付ける。
// 中身は base45 にして英数字モードで入れ、detect で戻す（理由は Base45.ts）。
// detect は zxing-wasm を直接使う。
// ブラウザ標準の BarcodeDetector は、Windows の Chromium には無い。
// base45 で戻せない QR（他の用途のもの）は、読まなかったことにする。
// 1回作って使い回す。
// 作り直すと、useSender が createCodes をやり直し、送信が別のものになる。
// zxing-wasm の wasm はライブラリ全体で1つなので、
// wasmUrl の違う QrCodeFormat を交互に使うと、そのたびに読み直しになる。
export class QrCodeFormat implements CodeFormat
{
  // 誤り訂正の強さ。強いほど汚れに強いが、1枚に入る量は減る。
  public readonly ecc: QrEcc;
  private readonly overrides: ZXingModuleOverrides;
  // detect で画素を取り出すキャンバス。
  // コマごとに作ると、1080p で毎回 8MB ほどを作っては捨てるので、1つを使い回す。
  // QrCodeFormat は1回作って使い回すので、画面を閉じてもキャンバスが残る。
  // 大きさは、ImageData 以外から最後に画素を取り出したコマのもの。
  // 受信画面はまた開くので、手放さずに使い回す。
  // 写真を読むと、その大きさのまま残る。
  private pixels: Pixels | null = null;

  public constructor(options: QrCodeFormatConfig)
  {
    this.ecc = options.ecc ?? "M";
    const wasmUrl = options.wasmUrl;
    this.overrides = {
      locateFile: (path, prefix) => (
        path.endsWith(".wasm") ? wasmUrl : prefix + path
      ),
    };
  }

  public draw(data: Uint8Array): SvgImage
  {
    const modules = encodeModules(data, this.ecc);
    const size = modules.length + MARGIN * 2;
    // 同じ行で続く黒マスは、1つの長方形にまとめる。
    // SVG の文字数がおよそ半分になる。
    const dark: string[] = [];
    modules.forEach((line, row) => {
      let col = 0;
      while(col < line.length)
      {
        if(!line[col])
        {
          col++;
          continue;
        }
        const start = col;
        while(col < line.length && line[col])
        {
          col++;
        }
        const width = col - start;
        dark.push(`M${start + MARGIN} ${row + MARGIN}h${width}v1h-${width}z`);
      }
    });
    const markup = `<svg xmlns="http://www.w3.org/2000/svg"`
      + ` viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`
      + `<rect width="${size}" height="${size}" fill="#fff"/>`
      + `<path d="${dark.join("")}" fill="#000"/>`
      + "</svg>";
    return { markup };
  }

  public async detect(src: ImageBitmapSource): Promise<readonly Detected[]>
  {
    prepareZXingModule({ overrides: this.overrides, equalityFn: isSameWasm });
    const image = await this.toImageData(src);
    const results = await readBarcodes(image, { formats: ["QRCode"] });
    const found: Detected[] = [];
    for(const result of results)
    {
      const data = Base45.decode(result.text);
      if(data == null)
      {
        continue;
      }
      found.push({
        data,
        box: [
          result.position.topLeft,
          result.position.topRight,
          result.position.bottomRight,
          result.position.bottomLeft,
        ],
      });
    }
    return found;
  }

  // zxing-wasm に渡すため、画素を取り出す。ImageData はそのまま使う。
  private async toImageData(src: ImageBitmapSource): Promise<ImageData>
  {
    if(isImageData(src))
    {
      return src;
    }
    const bitmap = await createImageBitmap(src);
    try
    {
      const { canvas, context } = this.getPixels();
      // 大きさを変えると中身も消えるので、違うときだけ変える。
      if(canvas.width !== bitmap.width || canvas.height !== bitmap.height)
      {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
      }
      // 前のコマの上に重ねず、上書きで描く。
      // 透明な画素から前のコマが透けないようにするため。
      // 大きさを変えると描き方も元に戻るので、描く前に毎回入れる。
      context.globalCompositeOperation = "copy";
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height);
    }
    finally
    {
      bitmap.close();
    }
  }

  private getPixels(): Pixels
  {
    if(this.pixels == null)
    {
      const canvas = new OffscreenCanvas(1, 1);
      // カメラの毎フレームで画素を読み出すので、読み出し向けにする。
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if(context == null)
      {
        throw new Error("OffscreenCanvas の 2d が使えない");
      }
      this.pixels = { canvas, context };
    }
    return this.pixels;
  }
}

// zxing-wasm は既定では overrides を浅く比べる。
// なので、インスタンスごとに locateFile が違うと、同じ URL でも wasm を読み直す。
// wasm の URL どうしを比べ、同じなら読み直さない。
function isSameWasm(
  cached: ZXingModuleOverrides,
  next: ZXingModuleOverrides
): boolean
{
  return cached.locateFile?.(WASM_FILE, "") === next.locateFile?.(WASM_FILE, "");
}

// ImageData の無い環境（Node のテスト）でも見分けられるよう、形で見る。
// zxing-wasm も同じ見方をする。
function isImageData(src: ImageBitmapSource): src is ImageData
{
  return "data" in src && "width" in src && "height" in src;
}
