import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";
import { EnvelopeFormat } from "photon-core/EnvelopeFormat";

function roundTrip(name: string, data: Uint8Array<ArrayBuffer>)
{
  const r = DataFormat.FILE.decode(DataFormat.FILE.encode({ name, data }));
  if(r === null)
  {
    throw new Error("戻せなかった");
  }
  return r;
}

describe("FileDataFormat", () =>
{
  it("名前とデータを往復する", () =>
  {
    const data = new Uint8Array([1, 2, 3, 255, 0, 42]);
    const r = roundTrip("photo.png", data);
    expect(r.name).toBe("photo.png");
    expect([...r.data]).toEqual([...data]);
  });

  it("名前が UTF-8 で 65535 バイトを超えると例外", () =>
  {
    const data = new Uint8Array(0);
    expect(() => DataFormat.FILE.encode({ name: "a".repeat(65535), data })).not.toThrow();
    expect(() => DataFormat.FILE.encode({ name: "a".repeat(65536), data })).toThrow(/ファイル名が長すぎる（UTF-8 で 65536 バイト/);
  });

  it("名前なしも往復する", () =>
  {
    const r = roundTrip("", new TextEncoder().encode("hello"));
    expect(r.name).toBe("");
    expect(new TextDecoder().decode(r.data)).toBe("hello");
  });

  it("名前の UTF-8 が壊れていれば null", () =>
  {
    expect(DataFormat.FILE.decode(new Uint8Array([0, 2, 0xff, 0xfe, 1, 2]))).toBeNull();
  });

  it("2バイトより短い本体は、名前なしで中身を写して返す", () =>
  {
    const body = new Uint8Array([7]);
    const r = DataFormat.FILE.decode(body);
    expect(r?.name).toBe("");
    expect([...(r?.data ?? [])]).toEqual([7]);
    expect(r?.data.buffer).toBeInstanceOf(ArrayBuffer);
    // 写しなので、返したものを書き換えても、受け取った本体は変わらない。
    r?.data.fill(0);
    expect([...body]).toEqual([7]);
    expect(DataFormat.FILE.decode(new Uint8Array(0))?.data).toHaveLength(0);
  });

  it("名前もデータも空なら往復する（本体はちょうど2バイト）", () =>
  {
    expect(DataFormat.FILE.encode({ name: "", data: new Uint8Array(0) })).toHaveLength(2);
    const r = roundTrip("", new Uint8Array(0));
    expect(r.name).toBe("");
    expect(r.data).toHaveLength(0);
  });

  it("種類と封筒を持つ", () =>
  {
    expect(DataFormat.FILE.type).toBe("photon.file");
    expect(DataFormat.FILE.envelope).toBe(EnvelopeFormat.FRAME);
  });

  it("日本語ファイル名も保持する", () =>
  {
    const r = roundTrip("メモ.txt", new Uint8Array([9]));
    expect(r.name).toBe("メモ.txt");
    expect([...r.data]).toEqual([9]);
  });
});
