// バイト列と2次元コードとの変換。
// どの2次元コードかは実装が決める（QR は photon-qr）。
export interface CodeFormat
{
  draw(data: Uint8Array): SvgImage;
  detect(src: ImageBitmapSource): Promise<readonly Detected[]>;
}

export interface SvgImage
{
  readonly markup: string;
}

export interface Detected
{
  readonly data: Uint8Array;
  readonly box: readonly Point[];
}

export interface Point
{
  readonly x: number;
  readonly y: number;
}
