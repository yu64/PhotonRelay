// base45（RFC 9285）⇄ Uint8Array。
// 任意のバイト列を、QR の英数字モードで使える 45 文字だけで書く。
// 2次元コードを読む部品は中身を文字として返すので、
// バイナリ（FRAME の封書）はこれで文字にしてから入れる。
// 生のバイトをバイトモードに入れると、pyzbar（Python 版）が文字として読み直して化ける。
// 2 バイトを 3 文字にし、英数字モードは 1 文字 5.5 ビットで入るので、
// バイトモードにそのまま入れるのと比べて 3% ほどしか増えない。
// 最初から文字のもの（URL の封筒）には使わない。

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

const BASE = 45;

export function encode(bytes: Uint8Array): string
{
  let text = "";
  let i = 0;
  for(; i + 1 < bytes.length; i += 2)
  {
    const n = bytes[i] * 256 + bytes[i + 1];
    text += ALPHABET[n % BASE]
      + ALPHABET[Math.floor(n / BASE) % BASE]
      + ALPHABET[Math.floor(n / (BASE * BASE))];
  }
  // 奇数バイトなら、最後の 1 バイトは 2 文字にする。
  if(i < bytes.length)
  {
    const n = bytes[i];
    text += ALPHABET[n % BASE] + ALPHABET[Math.floor(n / BASE)];
  }
  return text;
}

// base45 を戻す。使えない文字や、長さ・値が合わないときは null。
export function decode(text: string): Uint8Array | null
{
  // 3 文字ずつで、余りが 1 文字になる長さは作られない。
  if(text.length % 3 === 1)
  {
    return null;
  }
  const rest = text.length % 3 === 2 ? 1 : 0;
  const bytes = new Uint8Array(Math.floor(text.length / 3) * 2 + rest);
  let at = 0;
  for(let i = 0; i < text.length; i += 3)
  {
    const chunk = text.slice(i, i + 3);
    let n = 0;
    for(let k = chunk.length - 1; k >= 0; k--)
    {
      const digit = ALPHABET.indexOf(chunk[k]);
      if(digit < 0)
      {
        return null;
      }
      n = n * BASE + digit;
    }
    if(chunk.length === 3)
    {
      // 3 文字で表せる値は 2 バイトより大きいことがある。
      if(n > 0xffff)
      {
        return null;
      }
      bytes[at++] = n >> 8;
      bytes[at++] = n & 0xff;
    }
    else
    {
      if(n > 0xff)
      {
        return null;
      }
      bytes[at++] = n;
    }
  }
  return bytes;
}
