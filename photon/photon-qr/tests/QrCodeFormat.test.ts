import { describe, it, expect, vi } from "vitest";
import * as fs from "node:fs";
import * as module from "node:module";
import qrcode from "qrcode-generator";
import { EnvelopeFormat } from "photon-core";
import { QrCodeFormat } from "photon-qr/QrCodeFormat";
import { encodeModules } from "photon-qr/QrModules";
import type { QrEcc } from "photon-qr/QrModules";

// Node の fetch は file: を読めないので、wasm を data URL にして渡す。
const wasmPath = module.createRequire(import.meta.url)
  .resolve("zxing-wasm/reader/zxing_reader.wasm");
const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");
const wasmUrl = `data:application/wasm;base64,${wasmBase64}`;

// rasterize で付ける余白のマス数と、1マスの画素数。
const MARGIN = 4;
const SCALE = 4;

function fillBytes(n: number, seed: number): Uint8Array
{
  let s = seed >>> 0;
  const a = new Uint8Array(n);
  for(let i = 0; i < n; i++)
  {
    s = (s * 1664525 + 1013904223) >>> 0;
    a[i] = s >>> 24;
  }
  return a;
}

// 白だけの画像。
// ImageData の無い Node 用に、形だけ合わせる。
function createBlank(width: number, height: number): ImageData
{
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  return { width, height, data, colorSpace: "srgb" };
}

// マス目を、余白 margin マス・1マス scale 画素の白黒の画像にする。
function rasterize(
  modules: boolean[][],
  margin: number,
  scale: number
): ImageData
{
  const size = (modules.length + margin * 2) * scale;
  const image = createBlank(size, size);
  const data = image.data;
  for(let y = 0; y < size; y++)
  {
    for(let x = 0; x < size; x++)
    {
      const row = Math.floor(y / scale) - margin;
      const col = Math.floor(x / scale) - margin;
      if(modules[row]?.[col] === true)
      {
        const i = (y * size + x) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
      }
    }
  }
  return image;
}

// 2枚を横に並べる。
function sideBySide(a: ImageData, b: ImageData): ImageData
{
  const width = a.width + b.width;
  const height = Math.max(a.height, b.height);
  const image = createBlank(width, height);
  const data = image.data;
  for(let y = 0; y < height; y++)
  {
    if(y < a.height)
    {
      const line = a.data.subarray(y * a.width * 4, (y + 1) * a.width * 4);
      data.set(line, y * width * 4);
    }
    if(y < b.height)
    {
      const line = b.data.subarray(y * b.width * 4, (y + 1) * b.width * 4);
      data.set(line, (y * width + a.width) * 4);
    }
  }
  return image;
}

// draw の SVG の黒マスを、1マスずつの [列, 行] にする。
// 同じ行で続く黒マスは1つの長方形にまとめてあるので、それを1マスずつに戻す。
function toCells(markup: string): number[][]
{
  const rects = [...markup.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)];
  return rects.flatMap((m) => Array.from(
    { length: Number(m[3]) },
    (_, i) => [Number(m[1]) + i, Number(m[2])]
  ));
}

describe("QrCodeFormat", () => {
  const format = new QrCodeFormat({ wasmUrl });

  it("既定の誤り訂正は M", () => {
    expect(format.ecc).toBe("M");
  });

  it("誤り訂正を渡せば、その強さになる", () => {
    const strong = new QrCodeFormat({ wasmUrl, ecc: "H" });

    expect(strong.ecc).toBe("H");
  });

  it("どのバイトも、そのまま読み戻せる", async () => {
    const data = new Uint8Array(256).map((_, i) => i);
    const image = rasterize(encodeModules(data, "M"), MARGIN, SCALE);

    const found = await format.detect(image);

    expect(found).toHaveLength(1);
    expect([...found[0].data]).toEqual([...data]);
  });

  const cases: [QrEcc, number][] = [
    ["L", 1],
    ["M", 300],
    ["Q", 600],
    ["H", 1000],
  ];
  it.each(cases)("誤り訂正 %s・%i バイトを読み戻せる", async (ecc, n) => {
    const data = fillBytes(n, n);
    const image = rasterize(encodeModules(data, ecc), MARGIN, 3);

    const found = await format.detect(image);

    expect(found).toHaveLength(1);
    expect([...found[0].data]).toEqual([...data]);
  });

  it("映った位置を、左上から時計回りの4点で返す", async () => {
    const modules = encodeModules(fillBytes(50, 1), "M");
    const image = rasterize(modules, MARGIN, SCALE);
    const near = MARGIN * SCALE;
    const far = (modules.length + MARGIN) * SCALE;

    const found = await format.detect(image);

    expect(found[0].box).toEqual([
      { x: near, y: near },
      { x: far, y: near },
      { x: far, y: far },
      { x: near, y: far },
    ]);
  });

  it("1枚に2つ映っていれば、両方読む", async () => {
    const a = fillBytes(40, 2);
    const b = fillBytes(80, 3);
    const imageA = rasterize(encodeModules(a, "M"), MARGIN, SCALE);
    const imageB = rasterize(encodeModules(b, "M"), MARGIN, SCALE);

    const found = await format.detect(sideBySide(imageA, imageB));

    const sorted = found
      .map((d) => [...d.data])
      .sort((x, y) => x.length - y.length);
    expect(sorted).toEqual([[...a], [...b]]);
  });

  it("FRAME の断片を描いて読めば、英数字モードの QR から戻せる", async () => {
    const body = fillBytes(1000, 7);
    const { parts, completeCount } = EnvelopeFormat.FRAME.split(body, "test.a");
    const merge = EnvelopeFormat.FRAME.createMerger(["test.a"]);
    const images = parts.take(completeCount).toArray()
      .map((part) => rasterize(encodeModules(part, "M"), MARGIN, 3));

    const results = [];
    for(const image of images)
    {
      const [found] = await format.detect(image);
      results.push(merge(found.data));
    }

    // completeCount 枚より前に揃うこともあるので、揃ったものを探す。
    const finished = results.flatMap((r) => (r.type === "finish" ? [[...r.body]] : []));
    expect(finished).toEqual([[...body]]);
  });

  it("文字の QR は、入れた文字のバイト列のまま読む", async () => {
    // FRAME の封書でない、ほかの用途の QR（小文字を含むのでバイトモードになる）。
    const qr = qrcode(0, "M");
    qr.addData("https://example.com/#/p2p?peer=a8f3", "Byte");
    qr.make();
    const n = qr.getModuleCount();
    const modules = Array.from(
      { length: n },
      (_, row) => Array.from({ length: n }, (_, col) => qr.isDark(row, col))
    );
    const image = rasterize(modules, MARGIN, SCALE);

    const found = await format.detect(image);

    expect(found).toHaveLength(1);
    expect(new TextDecoder().decode(found[0].data)).toBe("https://example.com/#/p2p?peer=a8f3");
  });

  it("英数字モードの文字だけなら、英数字モードで入れる（バイトモードより小さい）", () => {
    const alphanumeric = new TextEncoder().encode("A".repeat(100));
    const other = new TextEncoder().encode("a".repeat(100));

    const alphanumericSize = encodeModules(alphanumeric, "M").length;
    const otherSize = encodeModules(other, "M").length;

    expect(alphanumericSize).toBeLessThan(otherSize);
  });

  it("何も映っていなければ空", async () => {
    const blank = createBlank(64, 64);

    const found = await format.detect(blank);

    expect(found).toEqual([]);
  });

  it("同じ wasmUrl なら、インスタンスが違っても wasm を読み直さない", async () => {
    const a = new QrCodeFormat({ wasmUrl });
    const b = new QrCodeFormat({ wasmUrl });
    const image = rasterize(encodeModules(fillBytes(10, 6), "M"), MARGIN, SCALE);
    await a.detect(image);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try
    {
      await b.detect(image);
      await a.detect(image);

      expect(fetchSpy).not.toHaveBeenCalled();
    }
    finally
    {
      fetchSpy.mockRestore();
    }
  });
});

describe("QrCodeFormat.draw", () => {
  const format = new QrCodeFormat({ wasmUrl });

  it("余白4マスを含めた大きさで、白地に黒のマスを描く", () => {
    const data = fillBytes(100, 4);
    const modules = encodeModules(data, "M");
    const size = modules.length + 8;
    const rect = `<rect width="${size}" height="${size}" fill="#fff"/>`;
    const expected: number[][] = [];
    modules.forEach((line, row) => line.forEach((isDark, col) => {
      if(isDark)
      {
        expected.push([col + 4, row + 4]);
      }
    }));

    const { markup } = format.draw(data);

    // 1マスずつに戻して比べる。
    const cells = toCells(markup);
    expect(markup).toContain(`viewBox="0 0 ${size} ${size}"`);
    expect(markup).toContain(`shape-rendering="crispEdges"`);
    expect(markup).toContain(rect);
    expect(cells).toEqual(expected);
  });

  it("誤り訂正を強くすると、同じ量でもマスが増える", () => {
    const data = fillBytes(200, 5);
    const sizeOf = (ecc: QrEcc): number => encodeModules(data, ecc).length;
    const viewBox = (ecc: QrEcc): string | undefined => {
      const { markup } = new QrCodeFormat({ wasmUrl, ecc }).draw(data);
      return markup.match(/viewBox="([^"]+)"/)?.[1];
    };

    const lowSize = sizeOf("L");
    const highSize = sizeOf("H");
    const lowViewBox = viewBox("L");
    const highViewBox = viewBox("H");

    expect(lowSize).toBeLessThan(highSize);
    expect(lowViewBox).toBe(`0 0 ${lowSize + 8} ${lowSize + 8}`);
    expect(highViewBox).toBe(`0 0 ${highSize + 8} ${highSize + 8}`);
  });

  it("入りきらないバイト列は、元のメッセージを付けた Error で投げる", () => {
    const drawTooLong = () => format.draw(new Uint8Array(3000));

    expect(drawTooLong).toThrow(Error);
    expect(drawTooLong).toThrow(
      /^QR にできない（3000 バイト、誤り訂正 M）: code length overflow/
    );
  });
});
