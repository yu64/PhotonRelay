import { test, expect } from "@playwright/test";

// QRシグナリングのループバック：同一ページで2つの QrPeer を作り、SDP を光学コーデック
// 経由で交換して接続し、DataChannel で 40KB のファイルを転送して byte一致を確かめる。
// カメラ2台なしで、WebRTC ハンドシェイク＋SDPが光学を通ること＋ファイルプロトコルを検証。

test("QRシグナリング: SDP交換→接続→40KB転送が byte一致", async ({ page }) =>
{
  await page.goto("/");
  const ok = await page.evaluate(async () =>
  {
    // @ts-expect-error vite が実行時に解決する（tsc は URL を解決できない）
    const { QrPeer } = await import("/src/p2p.ts");
    // @ts-expect-error vite が実行時に解決する
    const fountain = await import("/src/codec/fountain.ts");

    // 文字列を光学コーデック（LT）に通して往復させる（実際の QR 経路の代理）。
    function throughOptical(text: string): string
    {
      const data = new TextEncoder().encode(text);
      const enc = new fountain.Encoder(data, 256);
      const dec = new fountain.Decoder(enc.k, enc.totalLen);
      let s = 0;
      while(!dec.isDone() && s < enc.k * 6)
      {
        dec.addSymbol(s, enc.symbol(s));
        s++;
      }
      return new TextDecoder().decode(dec.result());
    }

    const a = new QrPeer();
    const b = new QrPeer();

    const fileData = new Uint8Array(40000);
    for(let i = 0; i < fileData.length; i++)
    {
      fileData[i] = (i * 13 + 7) & 0xff;
    }

    const chunks: Uint8Array[] = [];
    let got = 0;
    const done = new Promise<boolean>((resolve) =>
    {
      b.onData = (d: string | ArrayBuffer) =>
      {
        if(typeof d === "string")
        {
          if(JSON.parse(d).kind === "done")
          {
            const total = new Uint8Array(got);
            let off = 0;
            for(const c of chunks)
            {
              total.set(c, off);
              off += c.length;
            }
            let eq = total.length === fileData.length;
            for(let i = 0; i < fileData.length && eq; i++)
            {
              eq = total[i] === fileData[i];
            }
            resolve(eq);
          }
        }
        else
        {
          const u = new Uint8Array(d);
          chunks.push(u);
          got += u.length;
        }
      };
    });
    const aOpen = new Promise<boolean>((r) => { a.onOpen = () => r(true); });

    const offer = await a.createOffer();
    const answer = await b.acceptOffer(throughOptical(offer));
    await a.acceptAnswer(throughOptical(answer));
    await aOpen;

    a.send(JSON.stringify({ kind: "meta", name: "f", size: fileData.length }));
    const ch = 16 * 1024;
    for(let off = 0; off < fileData.length; off += ch)
    {
      a.send(fileData.slice(off, off + ch).buffer);
    }
    a.send(JSON.stringify({ kind: "done" }));
    return await done;
  });
  expect(ok).toBe(true);
});
