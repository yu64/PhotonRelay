import { describe, it, expect } from "vitest";
import { UrlEnvelopeFormat } from "photon-core/envelope/UrlEnvelopeFormat";

const BASE_URL = "https://example.test/photon/";

function getFirstPart(
  format: UrlEnvelopeFormat,
  body: Uint8Array,
  dataType: string
): Uint8Array
{
  return format.split(body, dataType).parts.take(1).toArray()[0];
}

describe("UrlEnvelopeFormat", () => {
  it("<baseUrl>#<dataType>/<base64url> の URL になり、1枚で戻せる", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const body = new Uint8Array([0xfb, 0xff, 0x00, 0x41]);

    const split = format.split(body, "app.peer-id");
    const part = split.parts.take(1).toArray()[0];
    const url = new TextDecoder().decode(part);
    const result = format.createMerger(["app.peer-id"])(part);

    expect(split.completeCount).toBe(1);
    expect(url).toBe(`${BASE_URL}#app.peer-id/-_8AQQ`);
    expect(result).toEqual({ type: "finish", dataType: "app.peer-id", body });
  });

  it("同じものが何度読めても、戻すのは一度だけ", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const part = getFirstPart(format, new Uint8Array([1]), "app.x");
    const merge = format.createMerger(["app.x"]);

    const firstResult = merge(part);
    const secondResult = merge(part);

    expect(firstResult.type).toBe("finish");
    expect(secondResult.type).toBe("skip");
  });

  it("同じ種類の別のものを挟んでも、前に戻したものはもう読まない", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const partA = getFirstPart(format, new Uint8Array([1]), "app.x");
    const partB = getFirstPart(format, new Uint8Array([2]), "app.x");
    const merge = format.createMerger(["app.x"]);

    const firstA = merge(partA);
    const firstB = merge(partB);
    const secondA = merge(partA);
    const secondB = merge(partB);

    expect(firstA.type).toBe("finish");
    expect(firstB.type).toBe("finish");
    expect(secondA.type).toBe("skip");
    expect(secondB.type).toBe("skip");
  });

  it("merger を作り直せば、同じものをまた読める", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const part = getFirstPart(format, new Uint8Array([1]), "app.x");

    const first = format.createMerger(["app.x"])(part);
    const again = format.createMerger(["app.x"])(part);

    expect(first.type).toBe("finish");
    expect(again).toEqual({
      type: "finish",
      dataType: "app.x",
      body: new Uint8Array([1]),
    });
  });

  it("種類の名前の / と # は、区切りと混ざらないように書いて戻す", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const body = new Uint8Array([1]);

    const part = getFirstPart(format, body, "a/b#c");
    const url = new TextDecoder().decode(part);
    const result = format.createMerger(["a/b#c"])(part);

    expect(url).toBe(`${BASE_URL}#a%2Fb%23c/AQ`);
    expect(result).toEqual({ type: "finish", dataType: "a/b#c", body });
  });

  it("baseUrl が違う・受け取らない種類は skip", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const merge = format.createMerger(["app.x"]);
    const other = new UrlEnvelopeFormat("https://other.test/");
    const otherPart = getFirstPart(other, new Uint8Array([1]), "app.x");
    const unknownPart = getFirstPart(format, new Uint8Array([1]), "app.y");

    const otherResult = merge(otherPart);
    const unknownResult = merge(unknownPart);

    expect(otherResult.type).toBe("skip");
    expect(unknownResult.type).toBe("skip");
  });

  it("壊れた本体・区切りの / が無いもの・UTF-8 でないものは skip", () => {
    const format = new UrlEnvelopeFormat(BASE_URL);
    const merge = format.createMerger(["app.x"]);
    const encode = (text: string) => new TextEncoder().encode(text);
    // 区切りの / が無いものは、
    // 種類の名前で始まり、残りが base64url として読めても読まない。
    const noSlash = encode(`${BASE_URL}#abcd`);

    const brokenResult = merge(encode(`${BASE_URL}#app.x/!!`));
    const noBodyResult = merge(encode(`${BASE_URL}#app.x`));
    const noSlashResult = format.createMerger(["abc"])(noSlash);
    const notTextResult = merge(new Uint8Array([0xff, 0xfe]));

    expect(brokenResult.type).toBe("skip");
    expect(noBodyResult.type).toBe("skip");
    expect(noSlashResult.type).toBe("skip");
    expect(notTextResult.type).toBe("skip");
  });
});
