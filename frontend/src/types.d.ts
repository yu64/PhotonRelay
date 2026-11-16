// BarcodeDetector（実験的Web API。lib.dom に無いため最小宣言）。動画QRの高速読取に使う。
declare class BarcodeDetector
{
  constructor(options?: { formats: string[] });
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}

// Vite の ?url 読み込み（配信URLの文字列になる）。WASM の同梱に使う。
declare module "*?url"
{
  const url: string;
  export default url;
}

// qrcode-generator は型を同梱しないため最小限の宣言を与える。
declare module "qrcode-generator"
{
  interface QRCode
  {
    addData(data: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, col: number): boolean;
  }
  export default function qrcode(typeNumber: number, errorCorrectionLevel: string): QRCode;
}
