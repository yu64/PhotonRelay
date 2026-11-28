import { afterEach, describe, it, expect, vi } from "vitest";
import type { MergeResult } from "photon-core/EnvelopeFormat";
import { FrameEnvelopeFormat } from "photon-core/envelope/FrameEnvelopeFormat";
import type { FrameProgress } from "photon-core/envelope/FrameEnvelopeFormat";
import * as Letter from "photon-core/envelope/Letter";
import * as LubyTransform from "photon-core/envelope/LubyTransform";
import type { Letter as LetterData } from "photon-core/envelope/Letter";
import * as TestUtil from "photon-core/tests/TestUtil";
import * as Base45 from "photon-core/util/Base45";

// 断片（base45 の文字）を封書に戻す。
function readLetter(part: Uint8Array): LetterData
{
  const letter = Base45.decode(new TextDecoder().decode(part));
  if(letter == null)
  {
    throw new Error("base45 で戻せない断片");
  }
  return Letter.decode(letter);
}

// 封書を断片（base45 の文字）にする。
function writeLetter(letter: LetterData): Uint8Array
{
  return new TextEncoder().encode(Base45.encode(Letter.encode(letter)));
}

// 決まった順に並べ替える（毎回同じ結果になるように）。
function shuffle<T>(items: T[], seed: number): T[]
{
  const out = items.slice();
  let x = seed;
  for(let i = out.length - 1; i > 0; i--)
  {
    x = (x * 1103515245 + 12345) >>> 0;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function feed(
  merge: (part: Uint8Array) => MergeResult<FrameProgress>,
  parts: Uint8Array[]
): MergeResult<FrameProgress>[]
{
  return parts.map((part) => merge(part));
}

function getFinishes(results: MergeResult<FrameProgress>[])
{
  return results.flatMap((r) => (r.type === "finish" ? [r] : []));
}

// split で断片を作り、sessionId が other と違うものになるまで作り直す。
// sessionId は 16 ビットの乱数なので、たまたま同じになることがある。
function splitOtherSession(
  createParts: () => Uint8Array[],
  other: number
): Uint8Array[]
{
  for(;;)
  {
    const parts = createParts();
    if(readLetter(parts[0]).sessionId !== other)
    {
      return parts;
    }
  }
}

const frame = new FrameEnvelopeFormat(256);

describe("FrameEnvelopeFormat", () => {
  it("先頭から completeCount 枚で戻せる", () => {
    const body = TestUtil.fillBytes(3000, 1);

    const split = frame.split(body, "test.a");
    const parts = split.parts.take(split.completeCount).toArray();
    const done = getFinishes(feed(frame.createMerger(["test.a"]), parts));

    expect(done).toHaveLength(1);
    expect(done[0].dataType).toBe("test.a");
    expect([...done[0].body]).toEqual([...body]);
  });

  it("順番ばらばら・抜け・重複があっても戻せる", () => {
    const body = TestUtil.fillBytes(5000, 2);
    const split = frame.split(body, "test.a");
    const parts = split.parts.take(split.completeCount * 3).toArray()
      .filter((_, i) => i % 3 !== 0);
    const noisy = shuffle([...parts, ...parts.slice(0, 10)], 7);

    const done = getFinishes(feed(frame.createMerger(["test.a"]), noisy));

    expect(done).toHaveLength(1);
    expect([...done[0].body]).toEqual([...body]);
  });

  it("途中は reading で、読めた枚数と、送る側と同じ目安を返す", () => {
    const split = frame.split(TestUtil.fillBytes(2000, 3), "test.a");
    const parts = split.parts.take(split.completeCount).toArray();

    const results = feed(frame.createMerger(["test.a"]), parts);

    const progress = results.flatMap((r) => (
      r.type === "reading" ? [r.progress] : []
    ));
    expect(progress.length).toBe(results.length - 1);
    expect(progress.map((p) => p.readCount)).toEqual(progress.map((_, i) => i + 1));
    expect(progress.every((p) => p.completeCount === split.completeCount)).toBe(true);
    expect(results.at(-1)?.type).toBe("finish");
  });

  it("同じ seed の重なりは、読めた枚数に数えない", () => {
    const split = frame.split(TestUtil.fillBytes(2000, 3), "test.a");
    const [first, second] = split.parts.take(2).toArray();
    const merge = frame.createMerger(["test.a"]);

    const results = feed(merge, [first, first, second]);

    expect(results.map((r) => r.type)).toEqual(["reading", "skip", "reading"]);
    expect(results[2].type === "reading" && results[2].progress.readCount).toBe(2);
  });

  it("違う種類・違う送信が混ざっても、それぞれ戻せる", () => {
    const a = TestUtil.fillBytes(1500, 4);
    const b = TestUtil.fillBytes(900, 5);
    const splitA = frame.split(a, "test.a");
    const splitB = frame.split(b, "test.b");
    const parts = [
      ...splitA.parts.take(splitA.completeCount).toArray(),
      ...splitB.parts.take(splitB.completeCount).toArray(),
    ];
    const mixed = shuffle(parts, 11);
    const merge = frame.createMerger(["test.a", "test.b"]);

    const done = getFinishes(feed(merge, mixed));

    const bodyDict = new Map(done.map((r) => [r.dataType, [...r.body]]));
    expect(done).toHaveLength(2);
    expect(bodyDict.get("test.a")).toEqual([...a]);
    expect(bodyDict.get("test.b")).toEqual([...b]);
  });

  it("同じ種類の新しい送信が来たら、前の送信は捨て、その封書はもう読まない", () => {
    const merge = frame.createMerger(["test.a"]);
    const oldSplit = frame.split(TestUtil.fillBytes(3000, 14), "test.a");
    const old = oldSplit.parts.take(30).toArray();
    const oldSessionId = readLetter(old[0]).sessionId;
    // take は元の iterator を閉じるので、1回で配列にする。
    const next = splitOtherSession(
      () => frame.split(TestUtil.fillBytes(3000, 15), "test.a").parts.take(1).toArray(),
      oldSessionId
    );

    const oldResults = feed(merge, old.slice(0, 10));
    const nextResults = feed(merge, next);
    const lateResults = feed(merge, old.slice(10));

    expect(oldResults.every((r) => r.type === "reading")).toBe(true);
    expect(nextResults[0].type).toBe("reading");
    expect(lateResults.every((r) => r.type === "skip")).toBe(true);
  });

  it("捨てた送信の封書があとで来ても読まず、新しい送信の途中を捨て返さない", () => {
    const merge = frame.createMerger(["test.a"]);
    const oldSplit = frame.split(TestUtil.fillBytes(3000, 16), "test.a");
    const old = oldSplit.parts.take(20).toArray();
    const oldSessionId = readLetter(old[0]).sessionId;
    const body = TestUtil.fillBytes(3000, 17);
    const nextParts = splitOtherSession(
      () => {
        const next = frame.split(body, "test.a");
        return next.parts.take(next.completeCount).toArray();
      },
      oldSessionId
    );
    feed(merge, old.slice(0, 10));
    // 切り替わりで、新しい送信の封書のあいだに前の送信の封書が混ざる。
    const mixed = nextParts.flatMap((part, i) => (
      i < 10 ? [part, old[10 + i]] : [part]
    ));

    const results = feed(merge, mixed);

    const oldResults = results.slice(0, 20).filter((_, i) => i % 2 === 1);
    const done = getFinishes(results);
    expect(oldResults.every((r) => r.type === "skip")).toBe(true);
    expect(done).toHaveLength(1);
    expect([...done[0].body]).toEqual([...body]);
  });

  it("2つ前に揃えた送信と sessionId が同じでも、新しい送信は読む", () => {
    const merge = frame.createMerger(["test.a"]);
    const splitOne = (value: number) => {
      const split = frame.split(new Uint8Array([value]), "test.a");
      return split.parts.take(1).toArray();
    };
    const first = splitOne(1);
    const firstSessionId = readLetter(first[0]).sessionId;
    const second = splitOtherSession(() => splitOne(2), firstSessionId);
    // 3つ目の送信の sessionId を、1つ目と同じにする。
    // 16ビットの乱数なので、たまたま起きる。
    const third = readLetter(splitOne(3)[0]);
    const collided = writeLetter({ ...third, sessionId: firstSessionId });

    const firstResults = feed(merge, first);
    const secondResults = feed(merge, second);
    const results = feed(merge, [collided]);

    expect(firstResults[0].type).toBe("finish");
    expect(secondResults[0].type).toBe("finish");
    expect(results[0].type).toBe("finish");
    expect(getFinishes(results)[0].body).toEqual(new Uint8Array([3]));
  });

  it("本体が 16MiB を超えれば例外", () => {
    // 大きな配列を作らずに試すため、長さだけ大きく見せる。
    const huge = Object.defineProperty(new Uint8Array(0), "length", {
      value: 16 * 1024 * 1024 + 1,
    });

    const splitHuge = () => frame.split(huge, "test.a");

    expect(splitHuge).toThrow(
      /本体が大きすぎる（16777217 バイト。上限は 16777216 バイト）/
    );
  });

  it("block が 65536 個を超えれば例外", () => {
    const tiny = new FrameEnvelopeFormat(1);

    const splitLimit = () => tiny.split(new Uint8Array(65536), "test.a");
    const splitOver = () => tiny.split(new Uint8Array(65537), "test.a");

    expect(splitLimit).not.toThrow();
    expect(splitOver).toThrow(/block が多すぎる（65537 個。上限は 65536 個）/);
  });

  it("totalLen か k が上限を超える封書は skip", () => {
    const merge = frame.createMerger(["test.a"]);
    const tinyMerge = new FrameEnvelopeFormat(1).createMerger(["test.a"]);
    const split = frame.split(new Uint8Array([1]), "test.a");
    const letter = readLetter(split.parts.take(1).toArray()[0]);
    const totalLen = 16 * 1024 * 1024 + 1;
    const hugeBody = writeLetter({ ...letter, totalLen, k: 65537 });
    const tinyLetter = { ...letter, payload: new Uint8Array(1) };
    const manyBlocks = writeLetter({
      ...tinyLetter,
      totalLen: 65537,
      k: 65537,
    });

    const hugeBodyResult = merge(hugeBody);
    const manyBlocksResult = tinyMerge(manyBlocks);

    expect(hugeBodyResult).toEqual({ type: "skip" });
    expect(manyBlocksResult).toEqual({ type: "skip" });
  });

  it("受け取らない種類は skip", () => {
    const split = frame.split(TestUtil.fillBytes(100, 6), "test.other");
    const parts = split.parts.take(20).toArray();

    const results = feed(frame.createMerger(["test.a"]), parts);

    expect(results.every((r) => r.type === "skip")).toBe(true);
  });

  it("封書でないものは skip", () => {
    const merge = frame.createMerger(["test.a"]);

    const shortResult = merge(new Uint8Array([1, 2, 3]));
    const noiseResult = merge(TestUtil.fillBytes(300, 8));

    expect(shortResult.type).toBe("skip");
    expect(noiseResult.type).toBe("skip");
  });

  it("断片は、QR の英数字モードで使える文字だけの base45 になる", () => {
    const split = frame.split(TestUtil.fillBytes(1000, 17), "test.a");

    const texts = split.parts.take(5).toArray()
      .map((part) => new TextDecoder().decode(part));

    expect(texts.every((text) => /^[0-9A-Z $%*+\-./:]+$/.test(text))).toBe(true);
  });

  it("base45 にしていない封書や、base45 で戻せない文字は skip", () => {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(new Uint8Array([1]), "test.a");
    const letter = readLetter(split.parts.take(1).toArray()[0]);

    const rawResult = merge(Letter.encode(letter));
    const textResult = merge(new TextEncoder().encode("https://example.com/"));

    expect(rawResult).toEqual({ type: "skip" });
    expect(textResult).toEqual({ type: "skip" });
  });

  it("揃った後に届いたものは skip", () => {
    const split = frame.split(TestUtil.fillBytes(500, 9), "test.a");
    const merge = frame.createMerger(["test.a"]);
    const parts = split.parts.take(split.completeCount + 5).toArray();

    const results = feed(merge, parts);

    const lateResults = results.slice(split.completeCount);
    expect(getFinishes(results)).toHaveLength(1);
    expect(lateResults.every((r) => r.type === "skip")).toBe(true);
  });

  it("k が 0 の封書は skip", () => {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(new Uint8Array([1]), "test.a");
    const letter = readLetter(split.parts.take(1).toArray()[0]);
    const zeroK = writeLetter({ ...letter, k: 0 });

    const result = merge(zeroK);

    expect(result).toEqual({ type: "skip" });
  });

  it("揃う前の同じ seed の重複と、同じ送信なのに長さの食い違う封書は skip", () => {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(TestUtil.fillBytes(1000, 11), "test.a");
    const [part, next] = split.parts.take(2).toArray();
    // k は同じ（4）まま totalLen だけ違う、形は正しい封書。
    const letter = readLetter(next);
    const otherLength = writeLetter({ ...letter, totalLen: 999 });

    const firstResult = merge(part);
    const duplicateResult = merge(part);
    const otherLengthResult = merge(otherLength);

    expect(firstResult.type).toBe("reading");
    expect(duplicateResult).toEqual({ type: "skip" });
    expect(otherLengthResult).toEqual({ type: "skip" });
  });

  it("どの blockSize でも、同じ設定の封筒どうしで戻せる", () => {
    const body = TestUtil.fillBytes(1000, 12);
    for(const blockSize of [1, 100, 1000, 4096])
    {
      const format = new FrameEnvelopeFormat(blockSize);

      const split = format.split(body, "test.a");
      const parts = split.parts.take(split.completeCount).toArray();
      const done = getFinishes(feed(format.createMerger(["test.a"]), parts));

      expect(done).toHaveLength(1);
      expect([...done[0].body]).toEqual([...body]);
    }
  });

  it("blockSize の違う封筒の封書は、k が合っていても skip", () => {
    // 500 バイトなら、blockSize 250 でも 256 でも k は 2。
    const other = new FrameEnvelopeFormat(250);
    const split = other.split(TestUtil.fillBytes(500, 13), "test.a");
    const parts = split.parts.take(split.completeCount).toArray();

    const results = feed(frame.createMerger(["test.a"]), parts);

    expect(results.every((r) => r.type === "skip")).toBe(true);
  });

  it("blockSize は 1 以上の整数", () => {
    const zero = () => new FrameEnvelopeFormat(0);
    const fraction = () => new FrameEnvelopeFormat(1.5);

    expect(zero).toThrow(/blockSize は 1 以上の整数にする（0）/);
    expect(fraction).toThrow(/blockSize は 1 以上の整数にする（1.5）/);
  });

  it("payload の長さや k が送信の決まりに合わない封書は skip", () => {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(TestUtil.fillBytes(1000, 10), "test.a");
    const letter = readLetter(split.parts.take(1).toArray()[0]);
    const payload = letter.payload.subarray(0, 100);
    const shortPayload = writeLetter({ ...letter, payload });
    const hugeK = writeLetter({ ...letter, k: 0xffffffff });
    const nextK = writeLetter({ ...letter, k: letter.k + 1 });

    const shortPayloadResult = merge(shortPayload);
    const hugeKResult = merge(hugeK);
    const nextKResult = merge(nextK);

    expect(shortPayloadResult).toEqual({ type: "skip" });
    expect(hugeKResult).toEqual({ type: "skip" });
    expect(nextKResult).toEqual({ type: "skip" });
  });

  it("crc32 が同じ種類を一緒に受け取ろうとすると例外", () => {
    // "plumless" と "buckeroo" は crc32 が同じ。
    const collided = () => frame.createMerger(["plumless", "buckeroo"]);
    const same = () => frame.createMerger(["test.a", "test.a"]);

    expect(collided).toThrow(/"plumless" と "buckeroo"/);
    expect(same).not.toThrow();
  });

  it("空の本体も戻せる", () => {
    const split = frame.split(new Uint8Array(0), "test.a");
    const parts = split.parts.take(split.completeCount).toArray();

    const done = getFinishes(feed(frame.createMerger(["test.a"]), parts));

    expect(done).toHaveLength(1);
    expect(done[0].body.length).toBe(0);
  });
});

// countToComplete は K が大きいと重い（1MB で約 90ms）ので、要るときに初めて、K ごとに1回だけ数える。
describe("FrameEnvelopeFormat の completeCount を数える時", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("split しただけでは数えない", () => {
    const format = new FrameEnvelopeFormat(256);
    const count = vi.spyOn(LubyTransform, "countToComplete");

    const split = format.split(TestUtil.fillBytes(3000, 20), "test.a");
    split.parts.take(3).toArray();

    expect(count).not.toHaveBeenCalled();
  });

  it("completeCount を読むと数え、同じ K の2回目からは数えない", () => {
    const format = new FrameEnvelopeFormat(256);
    // 3000 バイトを 256 バイトずつに分けると、K は 12。
    const expected = LubyTransform.countToComplete(12);
    const count = vi.spyOn(LubyTransform, "countToComplete");
    const split = format.split(TestUtil.fillBytes(3000, 21), "test.a");
    const other = format.split(TestUtil.fillBytes(3000, 22), "test.a");

    const first = split.completeCount;
    const again = split.completeCount;
    const otherCount = other.completeCount;

    expect(count).toHaveBeenCalledTimes(1);
    expect(first).toBe(expected);
    expect(again).toBe(first);
    expect(otherCount).toBe(first);
  });

  it("新しい送信の最初の封書を読んでも数えず、進み具合の completeCount を読むと同じ K で1回だけ数える", () => {
    const format = new FrameEnvelopeFormat(256);
    const parts = format.split(TestUtil.fillBytes(3000, 23), "test.a").parts.take(3).toArray();
    const merge = format.createMerger(["test.a"]);
    const count = vi.spyOn(LubyTransform, "countToComplete");

    const results = feed(merge, parts);
    const before = count.mock.calls.length;
    const completeCounts = results.map((r) => (
      r.type === "reading" ? r.progress.completeCount : null
    ));

    expect(before).toBe(0);
    expect(count).toHaveBeenCalledTimes(1);
    expect(completeCounts.every((c) => c === completeCounts[0])).toBe(true);
  });

  it("送る側で数えた K は、読む側でもう一度数えない", () => {
    const format = new FrameEnvelopeFormat(256);
    const split = format.split(TestUtil.fillBytes(3000, 24), "test.a");
    const count = vi.spyOn(LubyTransform, "countToComplete");
    const sent = split.completeCount;
    const merge = format.createMerger(["test.a"]);

    const result = merge(split.parts.take(1).toArray()[0]);
    const read = result.type === "reading" ? result.progress.completeCount : null;

    expect(read).toBe(sent);
    expect(count).toHaveBeenCalledTimes(1);
  });
});
