// バイト列と2次元コードとの変換。
// どの2次元コードかは実装が決める（QR は photon-qr）。
export interface CodeFormat
{
  // data を1枚の2次元コードにする。1枚に入りきらなければ投げる。
  draw(data: Uint8Array): SvgImage;
  // 画像の中の2次元コードを読む。見つからなければ空の配列を返す。
  detect(src: ImageBitmapSource): Promise<readonly Detected[]>;
}

export interface SvgImage
{
  // <svg> 要素1つの文字列。
  // 送る中身の文字を入れない（そのまま DOM に入れられるように）。
  readonly markup: string;
}

export interface Detected
{
  readonly data: Uint8Array;
  // detect に渡した画像の画素の座標。
  // 点は左上・右上・右下・左下の順の4つ。
  readonly box: readonly Point[];
}

export interface Point
{
  readonly x: number;
  readonly y: number;
}
