import { describe, it, expect } from "vitest";
import type { MergeResult } from "photon-core/EnvelopeFormat";
import { FrameEnvelopeFormat } from "photon-core/envelope/FrameEnvelopeFormat";
import * as Letter from "photon-core/envelope/Letter";

function fillBytes(n: number, seed: number): Uint8Array
{
  const out = new Uint8Array(n);
  let x = seed;
  for(let i = 0; i < n; i++)
  {
    x = (x * 1103515245 + 12345) >>> 0;
    out[i] = x >>> 24;
  }
  return out;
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

function feed(merge: (part: Uint8Array) => MergeResult<number>, parts: Uint8Array[]): MergeResult<number>[]
{
  return parts.map((part) => merge(part));
}

function finishes(results: MergeResult<number>[])
{
  return results.flatMap((r) => r.type === "finish" ? [r] : []);
}

const frame = new FrameEnvelopeFormat(256);

describe("FrameEnvelopeFormat", () =>
{
  it("先頭から completeCount 枚で戻せる", () =>
  {
    const body = fillBytes(3000, 1);
    const split = frame.split(body, "test.a");
    const parts = split.parts.take(split.completeCount).toArray();
    const done = finishes(feed(frame.createMerger(["test.a"]), parts));
    expect(done).toHaveLength(1);
    expect(done[0].dataType).toBe("test.a");
    expect([...done[0].body]).toEqual([...body]);
  });

  it("順番ばらばら・抜け・重複があっても戻せる", () =>
  {
    const body = fillBytes(5000, 2);
    const split = frame.split(body, "test.a");
    const parts = split.parts.take(split.completeCount * 3).toArray()
      .filter((_, i) => i % 3 !== 0);
    const noisy = shuffle([...parts, ...parts.slice(0, 10)], 7);
    const done = finishes(feed(frame.createMerger(["test.a"]), noisy));
    expect(done).toHaveLength(1);
    expect([...done[0].body]).toEqual([...body]);
  });

  it("途中は reading で、割合が増えていく", () =>
  {
    const split = frame.split(fillBytes(2000, 3), "test.a");
    const results = feed(frame.createMerger(["test.a"]), split.parts.take(split.completeCount).toArray());
    const progress = results.flatMap((r) => r.type === "reading" ? [r.progress] : []);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every((p, i) => p >= 0 && p < 1 && (i === 0 || p >= progress[i - 1]))).toBe(true);
    expect(results.at(-1)?.type).toBe("finish");
  });

  it("違う種類・違う送信が混ざっても、それぞれ戻せる", () =>
  {
    const a = fillBytes(1500, 4);
    const b = fillBytes(900, 5);
    const splitA = frame.split(a, "test.a");
    const splitB = frame.split(b, "test.b");
    const mixed = shuffle([
      ...splitA.parts.take(splitA.completeCount).toArray(),
      ...splitB.parts.take(splitB.completeCount).toArray(),
    ], 11);
    const done = finishes(feed(frame.createMerger(["test.a", "test.b"]), mixed));
    const byType = new Map(done.map((r) => [r.dataType, [...r.body]]));
    expect(done).toHaveLength(2);
    expect(byType.get("test.a")).toEqual([...a]);
    expect(byType.get("test.b")).toEqual([...b]);
  });

  it("受け取らない種類は skip", () =>
  {
    const split = frame.split(fillBytes(100, 6), "test.other");
    const results = feed(frame.createMerger(["test.a"]), split.parts.take(20).toArray());
    expect(results.every((r) => r.type === "skip")).toBe(true);
  });

  it("封書でないものは skip", () =>
  {
    const merge = frame.createMerger(["test.a"]);
    expect(merge(new Uint8Array([1, 2, 3])).type).toBe("skip");
    expect(merge(fillBytes(300, 8)).type).toBe("skip");
  });

  it("揃った後に届いたものは skip", () =>
  {
    const split = frame.split(fillBytes(500, 9), "test.a");
    const merge = frame.createMerger(["test.a"]);
    const parts = split.parts.take(split.completeCount + 5).toArray();
    const results = feed(merge, parts);
    expect(finishes(results)).toHaveLength(1);
    expect(results.slice(split.completeCount).every((r) => r.type === "skip")).toBe(true);
  });

  it("k が 0 の封書は skip", () =>
  {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(new Uint8Array([1]), "test.a");
    const letter = Letter.decode(split.parts.take(1).toArray()[0]);
    expect(merge(Letter.encode({ ...letter, k: 0 }))).toEqual({ type: "skip" });
  });

  it("揃う前の同じ seed の重複と、同じ送信なのに長さの食い違う封書は skip", () =>
  {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(fillBytes(1000, 11), "test.a");
    const [part, next] = split.parts.take(2).toArray();
    expect(merge(part).type).toBe("reading");
    expect(merge(part)).toEqual({ type: "skip" });
    // k は同じ（4）まま total_len だけ違う、形は正しい封書。
    const letter = Letter.decode(next);
    expect(merge(Letter.encode({ ...letter, total_len: 999 }))).toEqual({ type: "skip" });
  });

  it("読む側は設定なしで、どの blockSize の送信も読める", () =>
  {
    const body = fillBytes(1000, 12);
    const merge = frame.createMerger(["test.a"]);
    for(const blockSize of [1, 100, 1000, 4096])
    {
      const split = new FrameEnvelopeFormat(blockSize).split(body, "test.a");
      const done = finishes(feed(merge, split.parts.take(split.completeCount).toArray()));
      expect(done).toHaveLength(1);
      expect([...done[0].body]).toEqual([...body]);
    }
  });

  it("同じ送信なのに payload の長さが違う封書は skip", () =>
  {
    const merge = frame.createMerger(["test.a"]);
    const [part, next] = new FrameEnvelopeFormat(100).split(fillBytes(1000, 13), "test.a").parts.take(2).toArray();
    expect(merge(part).type).toBe("reading");
    // total_len 1000 は blockSize 200 でも k が 5 で合うが、この送信の blockSize は 100。
    const letter = Letter.decode(next);
    expect(merge(Letter.encode({ ...letter, k: 5, payload: new Uint8Array(200) }))).toEqual({ type: "skip" });
  });

  it("blockSize は 1 以上の整数", () =>
  {
    expect(() => new FrameEnvelopeFormat(0)).toThrow();
    expect(() => new FrameEnvelopeFormat(1.5)).toThrow();
  });

  it("block が上限（2^24 個）を超える本体は split で例外", () =>
  {
    expect(() => new FrameEnvelopeFormat(1).split(new Uint8Array(2 ** 24 + 1), "test.a")).toThrow();
  });

  it("payload の長さや k が送信の決まりに合わない封書は skip", () =>
  {
    const merge = frame.createMerger(["test.a"]);
    const split = frame.split(fillBytes(1000, 10), "test.a");
    const letter = Letter.decode(split.parts.take(1).toArray()[0]);
    expect(merge(Letter.encode({ ...letter, payload: letter.payload.subarray(0, 100) }))).toEqual({ type: "skip" });
    expect(merge(Letter.encode({ ...letter, k: 0xffffffff }))).toEqual({ type: "skip" });
    // k は total_len と合っているが、上限（2^24）を超える。
    expect(merge(Letter.encode({ ...letter, k: 2 ** 24 + 1, total_len: 2 ** 24 + 1, payload: new Uint8Array(1) }))).toEqual({ type: "skip" });
    expect(merge(Letter.encode({ ...letter, k: letter.k + 1 }))).toEqual({ type: "skip" });
  });

  it("crc32 が同じ種類を一緒に受け取ろうとすると例外", () =>
  {
    // "plumless" と "buckeroo" は crc32 が同じ。
    expect(() => frame.createMerger(["plumless", "buckeroo"])).toThrow();
    expect(() => frame.createMerger(["test.a", "test.a"])).not.toThrow();
  });

  it("空の本体も戻せる", () =>
  {
    const split = frame.split(new Uint8Array(0), "test.a");
    const done = finishes(feed(frame.createMerger(["test.a"]), split.parts.take(split.completeCount).toArray()));
    expect(done).toHaveLength(1);
    expect(done[0].body.length).toBe(0);
  });
});
