import { describe, it, expect } from "vitest";
import { UrlEnvelopeFormat } from "photon-core/envelope/UrlEnvelopeFormat";

const BaseUrl = "https://example.test/photon/";

function first(
  format: UrlEnvelopeFormat,
  body: Uint8Array,
  dataType: string
): Uint8Array
{
  return format.split(body, dataType).parts.take(1).toArray()[0];
}

describe("UrlEnvelopeFormat", () => {
  it("<baseUrl>#<dataType>/<base64url> の URL になり、1枚で戻せる", () => {
    const format = new UrlEnvelopeFormat(BaseUrl);
    const body = new Uint8Array([0xfb, 0xff, 0x00, 0x41]);
    const split = format.split(body, "app.peer-id");
    expect(split.completeCount).toBe(1);
    const part = split.parts.take(1).toArray()[0];
    const url = new TextDecoder().decode(part);
    expect(url).toBe(`${BaseUrl}#app.peer-id/-_8AQQ`);
    const result = format.createMerger(["app.peer-id"])(part);
    expect(result).toEqual({ type: "finish", dataType: "app.peer-id", body });
  });

  it("同じものが何度読めても、戻すのは一度だけ", () => {
    const format = new UrlEnvelopeFormat(BaseUrl);
    const part = first(format, new Uint8Array([1]), "app.x");
    const merge = format.createMerger(["app.x"]);
    expect(merge(part).type).toBe("finish");
    expect(merge(part).type).toBe("skip");
  });

  it("baseUrl が違う・受け取らない種類・壊れた本体は skip", () => {
    const format = new UrlEnvelopeFormat(BaseUrl);
    const merge = format.createMerger(["app.x"]);
    const encode = (text: string) => new TextEncoder().encode(text);
    const other = new UrlEnvelopeFormat("https://other.test/");
    const otherPart = first(other, new Uint8Array([1]), "app.x");
    const unknownPart = first(format, new Uint8Array([1]), "app.y");
    expect(merge(otherPart).type).toBe("skip");
    expect(merge(unknownPart).type).toBe("skip");
    expect(merge(encode(`${BaseUrl}#app.x/!!`)).type).toBe("skip");
    expect(merge(encode(`${BaseUrl}#app.x`)).type).toBe("skip");
    // 区切りの / が無いものは、
    // 種類の名前で始まり、残りが base64url として読めても読まない。
    const noSlash = encode(`${BaseUrl}#abcd`);
    expect(format.createMerger(["abc"])(noSlash).type).toBe("skip");
    expect(merge(new Uint8Array([0xff, 0xfe])).type).toBe("skip");
  });
});
