// photon-core のテストで使う、決まった値を出す乱数とバイト列の道具。

// 決定的な擬似乱数（テストを再現可能にし、ミューテーション結果を安定させる）。
export function makeRng(seed: number): () => number
{
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s;
  };
}

export function fillBytes(n: number, seed: number): Uint8Array
{
  const r = makeRng(seed);
  const a = new Uint8Array(n);
  for(let i = 0; i < n; i++)
  {
    a[i] = r() & 0xff;
  }
  return a;
}
