// QR 検出エンジンの選択。ネイティブ BarcodeDetector（Android/macOS/ChromeOS の Chrome）を優先し、
// 無ければ zxing-cpp の WASM 版を使う。どちらも1フレーム内の複数QRを全部返す。
// WASM は CDN ではなくアプリと一緒に配信する（Vite の ?url で同梱）。

import { BarcodeDetector as ZxingBarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

export type QrEngine = "native" | "wasm";

export type QrDetector = {
  readonly engine: QrEngine;
  detect(source: HTMLVideoElement): Promise<string[]>;
};

// 使えるエンジンで検出器を作る。prefer を指定するとそれだけを試す。どれも無ければ null。
export async function createQrDetector(prefer?: QrEngine): Promise<QrDetector | null>
{
  if(prefer !== "wasm" && "BarcodeDetector" in window)
  {
    const native = new BarcodeDetector({ formats: ["qr_code"] });
    return {
      engine: "native",
      detect: async (source) => (await native.detect(source)).map((c) => c.rawValue),
    };
  }
  if(prefer === "native") return null;
  try
  {
    await prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path),
      },
      fireImmediately: true,
    });
    const zxing = new ZxingBarcodeDetector({ formats: ["qr_code"] });
    return {
      engine: "wasm",
      detect: async (source) => (await zxing.detect(source)).map((c) => c.rawValue),
    };
  }
  catch
  {
    return null;
  }
}
