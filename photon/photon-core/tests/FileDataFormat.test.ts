import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";
import { EnvelopeFormat } from "photon-core/EnvelopeFormat";

function roundTrip(name: string, data: Uint8Array<ArrayBuffer>)
{
  const r = DataFormat.File.decode(DataFormat.File.encode({ name, data }));
  if(r === null)
  {
    throw new Error("戻せなかった");
  }
  return r;
}

function decodeOrThrow(body: Uint8Array)
{
  const r = DataFormat.File.decode(body);
  if(r == null)
  {
    throw new Error("戻せなかった");
  }
  return r;
}

describe("FileDataFormat", () => {
  it("名前とデータを往復する", () => {
    const data = new Uint8Array([1, 2, 3, 255, 0, 42]);

    const r = roundTrip("photo.png", data);

    expect(r.name).toBe("photo.png");
    expect([...r.data]).toEqual([...data]);
  });

  it("名前が UTF-8 で 65535 バイトを超えると例外", () => {
    const data = new Uint8Array(0);
    const longest = "a".repeat(65535);
    const tooLong = "a".repeat(65536);

    expect(() => DataFormat.File.encode({ name: longest, data })).not.toThrow();
    expect(() => DataFormat.File.encode({ name: tooLong, data })).toThrow(
      /ファイル名が長すぎる（UTF-8 で 65536 バイト/
    );
  });

  it("名前なしも往復する", () => {
    const r = roundTrip("", new TextEncoder().encode("hello"));

    expect(r.name).toBe("");
    expect(new TextDecoder().decode(r.data)).toBe("hello");
  });

  it("名前の UTF-8 が壊れていれば null", () => {
    const body = new Uint8Array([0, 2, 0xff, 0xfe, 1, 2]);

    const r = DataFormat.File.decode(body);

    expect(r).toBeNull();
  });

  it("2バイトより短い本体は、名前なしで中身を写して返す", () => {
    const body = new Uint8Array([7]);

    const r = decodeOrThrow(body);
    const data = [...r.data];
    // 写しなので、返したものを書き換えても、受け取った本体は変わらない。
    r.data.fill(0);

    expect(r.name).toBe("");
    expect(data).toEqual([7]);
    expect(r.data.buffer).toBeInstanceOf(ArrayBuffer);
    expect([...body]).toEqual([7]);
  });

  it("空の本体は、名前なしの空のデータを返す", () => {
    const body = new Uint8Array(0);

    const r = decodeOrThrow(body);

    expect(r.name).toBe("");
    expect(r.data).toHaveLength(0);
  });

  it("名前もデータも空なら往復する（本体はちょうど2バイト）", () => {
    const body = DataFormat.File.encode({ name: "", data: new Uint8Array(0) });
    const r = roundTrip("", new Uint8Array(0));

    expect(body).toHaveLength(2);
    expect(r.name).toBe("");
    expect(r.data).toHaveLength(0);
  });

  it("種類と封筒を持つ", () => {
    expect(DataFormat.File.type).toBe("photon.file");
    expect(DataFormat.File.envelope).toBe(EnvelopeFormat.Frame);
  });

  it("日本語ファイル名も保持する", () => {
    const r = roundTrip("メモ.txt", new Uint8Array([9]));

    expect(r.name).toBe("メモ.txt");
    expect([...r.data]).toEqual([9]);
  });
});
