// 仲介サーバーで相手を探すための ID（a8f3-k2q9 のような形）。
// 人が読み上げたり打ったりするので、見間違えやすい文字（0 o 1 l i）は使わない。
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

// 4文字を2つ、- でつなぐ。31^8 ≒ 8.5×10^11 通りあり、同時に使う人どうしでまず重ならない。
const GROUP_LENGTH = 4;
const GROUP_COUNT = 2;

const CHARS_PATTERN = new RegExp(`^[${ALPHABET}]+$`);

// 新しい ID を作る。
export function createPeerId(): string
{
  const random = crypto.getRandomValues(new Uint8Array(GROUP_LENGTH * GROUP_COUNT));
  const chars = Array.from(random, (byte) => ALPHABET[byte % ALPHABET.length]);
  const groups: string[] = [];
  for(let i = 0; i < GROUP_COUNT; i++)
  {
    groups.push(chars.slice(i * GROUP_LENGTH, (i + 1) * GROUP_LENGTH).join(""));
  }
  return groups.join("-");
}

// 人が入れた文字から ID を取り出す。ID の形でなければ null。
// 接続用のリンク（…#/p2p?peer=ID）を貼っても読む。大文字と、空白・- の有る無しは問わない。
export function toPeerId(input: string): string | null
{
  const fromLink = /[?&]peer=([^&#]+)/.exec(input)?.[1];
  const raw = (fromLink ?? input).toLowerCase().replaceAll(/[\s-]/g, "");
  if(raw.length !== GROUP_LENGTH * GROUP_COUNT || !CHARS_PATTERN.test(raw))
  {
    return null;
  }
  const groups: string[] = [];
  for(let i = 0; i < GROUP_COUNT; i++)
  {
    groups.push(raw.slice(i * GROUP_LENGTH, (i + 1) * GROUP_LENGTH));
  }
  return groups.join("-");
}
