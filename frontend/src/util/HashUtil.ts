// SHA-256 の16進。送る側と受ける側で、画面に出して見比べる。
export async function toSha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string>
{
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
