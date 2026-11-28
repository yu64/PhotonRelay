// SHA-256 を計算できなかったしるし。計算中（null）と区別する。
// crypto.subtle は安全なコンテキスト（https か localhost）でしか使えないため、
// http://<PCのIP> で開くと計算できない。
export const SHA256_UNAVAILABLE = Symbol("SHA256_UNAVAILABLE");

// SHA-256 の16進か、計算できなかったしるし。
export type Sha256Hex = string | typeof SHA256_UNAVAILABLE;

// SHA-256 の16進。送る側と受ける側で、画面に出して見比べる。
export async function toSha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string>
{
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// toSha256Hex と同じだが、計算できなければ reject せずに SHA256_UNAVAILABLE にする。
export async function toSha256HexOrUnavailable(data: Uint8Array<ArrayBuffer>): Promise<Sha256Hex>
{
  try
  {
    return await toSha256Hex(data);
  }
  catch
  {
    return SHA256_UNAVAILABLE;
  }
}
