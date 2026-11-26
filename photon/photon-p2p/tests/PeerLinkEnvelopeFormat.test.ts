import { describe, it, expect } from "vitest";
import { createCodes } from "photon-core";
import type { CodeFormat } from "photon-core";
import { createPeerLinkFormat, PEER_LINK_TYPE } from "photon-p2p/PeerLinkEnvelopeFormat";

const LINK_BASE = "https://example.com/app/#/p2p?peer=";

const format = createPeerLinkFormat(LINK_BASE);

function encode(text: string): Uint8Array
{
  return new TextEncoder().encode(text);
}

function firstPart(id: string): string
{
  const { parts } = format.envelope.split(format.encode(id), format.type);
  return new TextDecoder().decode(parts.next().value as Uint8Array);
}

describe("PeerLinkEnvelopeFormat", () => {
  it("ID を、linkBase に続けたリンクにする", () => {
    expect(firstPart("a8f3-k2q9")).toBe(`${LINK_BASE}a8f3-k2q9`);
  });

  it("1枚で戻せる", () => {
    const { completeCount } = format.envelope.split(format.encode("a8f3-k2q9"), format.type);

    expect(completeCount).toBe(1);
  });

  it("ID の形でない本体や、ほかの種類は送らない", () => {
    expect(() => format.envelope.split(format.encode("だめ"), format.type)).toThrow();
    expect(() => format.envelope.split(format.encode("a8f3-k2q9"), "photon.text")).toThrow();
  });

  it("リンクを読むと ID が戻る", () => {
    const merge = format.envelope.createMerger([PEER_LINK_TYPE]);

    const result = merge(encode(firstPart("a8f3-k2q9")));

    expect(result.type).toBe("finish");
    expect(result.type === "finish" && format.decode(result.body)).toBe("a8f3-k2q9");
  });

  it("別の住所で開いた画面のリンクも読む", () => {
    const merge = format.envelope.createMerger([PEER_LINK_TYPE]);

    const result = merge(encode("http://192.168.0.10:5181/#/p2p?peer=a8f3-k2q9"));

    expect(result.type === "finish" && format.decode(result.body)).toBe("a8f3-k2q9");
  });

  it("一度読んだ ID は二度目から読まない", () => {
    const merge = format.envelope.createMerger([PEER_LINK_TYPE]);
    const part = encode(firstPart("a8f3-k2q9"));

    merge(part);

    expect(merge(part)).toEqual({ type: "skip" });
  });

  it.each([
    ["ID だけの文字", "a8f3-k2q9"],
    ["peer の無い URL", "https://example.com/#/p2p"],
    ["ID の形でない peer", "https://example.com/#/p2p?peer=zzz"],
    ["URL でない文字", "peer=a8f3-k2q9"],
  ])("%s は読まない", (_, text) => {
    const merge = format.envelope.createMerger([PEER_LINK_TYPE]);

    expect(merge(encode(text))).toEqual({ type: "skip" });
  });

  it("UTF-8 でないものは読まない", () => {
    const merge = format.envelope.createMerger([PEER_LINK_TYPE]);

    expect(merge(new Uint8Array([0xff, 0xfe]))).toEqual({ type: "skip" });
  });

  it("受け取る種類に入っていなければ読まない", () => {
    const merge = format.envelope.createMerger(["photon.text"]);

    expect(merge(encode(firstPart("a8f3-k2q9")))).toEqual({ type: "skip" });
  });

  it("createCodes で、リンクの文字のまま描く", () => {
    const drawn: string[] = [];
    const codeFormat: CodeFormat = {
      draw: (data) => {
        drawn.push(new TextDecoder().decode(data));
        return { markup: "<svg></svg>" };
      },
      detect: () => Promise.resolve([]),
    };

    createCodes("a8f3-k2q9", format, codeFormat).codes.next();

    expect(drawn).toEqual([`${LINK_BASE}a8f3-k2q9`]);
  });
});
