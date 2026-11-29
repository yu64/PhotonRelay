import { describe, it, expect } from "vitest";
import { BOOT_FORMAT } from "@/boot/BootFormat";
import { IndexedEnvelopeFormat } from "@/boot/IndexedEnvelopeFormat";

const TYPE = "app.boot";

// 決まった値を並べたバイト列。
function fillBytes(length: number, seed: number): Uint8Array
{
  return Uint8Array.from({ length }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 0xff);
}

function toTexts(format: IndexedEnvelopeFormat, body: Uint8Array): string[]
{
  const { parts, completeCount } = format.split(body, TYPE);
  return parts.take(completeCount).toArray().map((part) => new TextDecoder().decode(part));
}

function encode(text: string): Uint8Array
{
  return new TextEncoder().encode(text);
}

// client/boot/stage0.py と同じ読み方。
// qr.data.decode().split("|", 2) で番号・全部の数・断片に分け、全部の数だけ揃ったら
// 番号の順につないで base64 を戻す。
function readLikeStage0(texts: readonly string[]): Uint8Array
{
  const chunks = new Map<number, string>();
  let total: number | null = null;
  for(const text of texts)
  {
    const [i, n, ...rest] = text.split("|");
    total = Number(n);
    chunks.set(Number(i), rest.join("|"));
    if(chunks.size === total)
    {
      break;
    }
  }
  let joined = "";
  for(let k = 0; k < (total ?? 0); k++)
  {
    joined += chunks.get(k);
  }
  return Uint8Array.from(atob(joined), (c) => c.charCodeAt(0));
}

function reading(readCount: number, totalCount: number)
{
  return { type: "reading", dataType: TYPE, progress: { readCount, totalCount } };
}

describe("IndexedEnvelopeFormat", () => {
  it("<番号>|<全部の数>|<base64 の断片> を、番号の順に繰り返す", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);
    const body = new Uint8Array([1, 2, 3, 4, 5, 6]);

    const { parts, completeCount } = format.split(body, TYPE);
    const texts = parts.take(5).toArray().map((part) => new TextDecoder().decode(part));

    expect(completeCount).toBe(2);
    expect(texts).toEqual(["0|2|AQID", "1|2|BAUG", "0|2|AQID", "1|2|BAUG", "0|2|AQID"]);
  });

  it("stage-0 と同じ読み方で、元の本体に戻る", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 250);
    const body = fillBytes(5000, 7);

    const read = readLikeStage0(toTexts(format, body));

    expect(read).toEqual(body);
  });

  it("どの順で読んでも、全部揃えば戻る", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 10);
    const body = fillBytes(100, 3);
    const merge = format.createMerger([TYPE]);
    const texts = toTexts(format, body).reverse();

    const results = texts.map((text) => merge(encode(text)));

    expect(results.at(-1)).toEqual({ type: "finish", dataType: TYPE, body });
    expect(results.slice(0, -1).every((result) => result.type === "reading")).toBe(true);
  });

  it("途中は、読めた数と全部の数を返す（同じ番号の重なりは数えない）", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);
    const merge = format.createMerger([TYPE]);

    const first = merge(encode("0|3|AQID"));
    const again = merge(encode("0|3|AQID"));
    const second = merge(encode("2|3|BwgJ"));

    expect(first).toEqual(reading(1, 3));
    expect(again).toEqual({ type: "skip" });
    expect(second).toEqual(reading(2, 3));
  });

  it("揃ったあとも映り続ける同じ断片は読まない", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);
    const merge = format.createMerger([TYPE]);
    const texts = toTexts(format, new Uint8Array([1, 2, 3, 4, 5, 6]));
    for(const text of texts)
    {
      merge(encode(text));
    }

    const results = texts.map((text) => merge(encode(text)));

    expect(results).toEqual([{ type: "skip" }, { type: "skip" }]);
  });

  it("全部の数が変わったら、別の送信として集め直す", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);
    const merge = format.createMerger([TYPE]);
    merge(encode("0|3|AQID"));

    const result = merge(encode("0|1|AQID"));

    expect(result).toEqual({ type: "finish", dataType: TYPE, body: new Uint8Array([1, 2, 3]) });
  });

  it("同じ番号に違う断片が来たら、別の送信として集め直す", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);
    const merge = format.createMerger([TYPE]);
    merge(encode("0|2|AQID"));
    merge(encode("1|2|BAUG"));
    merge(encode("0|2|CQkJ"));

    const result = merge(encode("1|2|CgoK"));

    expect(result).toEqual({
      type: "finish",
      dataType: TYPE,
      body: new Uint8Array([9, 9, 9, 10, 10, 10]),
    });
  });

  it("空の本体も、空の断片1つで送って戻せる", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);
    const merge = format.createMerger([TYPE]);

    const texts = toTexts(format, new Uint8Array(0));
    const result = merge(encode(texts[0]));

    expect(texts).toEqual(["0|1|"]);
    expect(result).toEqual({ type: "finish", dataType: TYPE, body: new Uint8Array(0) });
  });

  it.each([
    ["形の違う文字", "abc"],
    ["番号が全部の数以上", "2|2|AQID"],
    ["全部の数が 0", "0|0|"],
    ["先頭に 0 の付いた番号", "01|2|AQID"],
    ["base64 に使わない文字", "0|1|AQ-D"],
    ["上限を超える全部の数", "0|65537|AQID"],
  ])("%s は読まない", (_, text) => {
    const merge = new IndexedEnvelopeFormat(TYPE, 4).createMerger([TYPE]);

    expect(merge(encode(text))).toEqual({ type: "skip" });
  });

  it("UTF-8 でないものは読まない", () => {
    const merge = new IndexedEnvelopeFormat(TYPE, 4).createMerger([TYPE]);

    expect(merge(new Uint8Array([0xff, 0xfe]))).toEqual({ type: "skip" });
  });

  it("受け取る種類に入っていなければ読まない", () => {
    const merge = new IndexedEnvelopeFormat(TYPE, 4).createMerger(["photon.text"]);

    expect(merge(encode("0|1|AQID"))).toEqual({ type: "skip" });
  });

  it("ほかの種類や、1 未満の断片の文字数は受け付けない", () => {
    const format = new IndexedEnvelopeFormat(TYPE, 4);

    expect(() => format.split(new Uint8Array([1]), "photon.text")).toThrow();
    expect(() => new IndexedEnvelopeFormat(TYPE, 0)).toThrow();
  });

  it("BOOT_FORMAT は本体をそのまま、番号付きの封筒に入れる", () => {
    const body = fillBytes(1000, 11);
    const { parts, completeCount } = BOOT_FORMAT.envelope.split(
      BOOT_FORMAT.encode(body),
      BOOT_FORMAT.type
    );
    const texts = parts.take(completeCount).toArray().map((part) => new TextDecoder().decode(part));

    expect(BOOT_FORMAT.type).toBe("photon.boot");
    expect(readLikeStage0(texts)).toEqual(body);
  });
});
