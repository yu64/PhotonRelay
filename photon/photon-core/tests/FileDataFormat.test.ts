import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core/DataFormat";

function roundTrip(name: string, data: Uint8Array<ArrayBuffer>)
{
  const r = DataFormat.FILE.decode(DataFormat.FILE.encode({ name, data }));
  if(r === null)
  {
    throw new Error("戻せなかった");
  }
  return r;
}

function decodeOrThrow(body: Uint8Array)
{
  const r = DataFormat.FILE.decode(body);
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

    expect(() => DataFormat.FILE.encode({ name: longest, data })).not.toThrow();
    expect(() => DataFormat.FILE.encode({ name: tooLong, data })).toThrow(
      /ファイル名が長すぎる（UTF-8 で 65536 バイト/
    );
  });

  it("名前なしも往復する", () => {
    const r = roundTrip("", new TextEncoder().encode("hello"));

    expect(r.name).toBe("");
    expect(new TextDecoder().decode(r.data)).toBe("hello");
  });

  it("名前の UTF-8 が壊れていれば null", () => {
    // nameLen=2、名前は UTF-8 として読めない 0xff 0xfe、データは 1, 2。
    const body = new Uint8Array([0, 2, 0xff, 0xfe, 1, 2]);

    const r = DataFormat.FILE.decode(body);

    expect(r).toBeNull();
  });

  it("nameLen が本体より長ければ、残りを名前にしてデータは空", () => {
    const body = new Uint8Array([0, 5, 0x61]);

    const r = decodeOrThrow(body);

    expect(r.name).toBe("a");
    expect(r.data).toHaveLength(0);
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

  it("データは写さず、受け取った本体の上をそのまま指す", () => {
    const body = DataFormat.FILE.encode({ name: "a.bin", data: new Uint8Array([1, 2, 3]) });

    const r = decodeOrThrow(body);

    // 大きなファイルで、本体の写しを作ってメモリを倍にしないため。
    expect(r.data.buffer).toBe(body.buffer);
    expect(r.data.byteOffset).toBe(2 + "a.bin".length);
    expect([...r.data]).toEqual([1, 2, 3]);
  });

  it("本体が SharedArrayBuffer の上なら、データは ArrayBuffer の上に写して返す", () => {
    const plain = DataFormat.FILE.encode({ name: "a", data: new Uint8Array([4, 5]) });
    const body = new Uint8Array(new SharedArrayBuffer(plain.length));
    body.set(plain);

    const r = decodeOrThrow(body);

    expect(r.data.buffer).toBeInstanceOf(ArrayBuffer);
    expect([...r.data]).toEqual([4, 5]);
  });

  it("空の本体は、名前なしの空のデータを返す", () => {
    const body = new Uint8Array(0);

    const r = decodeOrThrow(body);

    expect(r.name).toBe("");
    expect(r.data).toHaveLength(0);
  });

  it("名前もデータも空なら往復する（本体はちょうど2バイト）", () => {
    const body = DataFormat.FILE.encode({ name: "", data: new Uint8Array(0) });
    const r = roundTrip("", new Uint8Array(0));

    expect(body).toHaveLength(2);
    expect(r.name).toBe("");
    expect(r.data).toHaveLength(0);
  });

  it("日本語ファイル名も保持する", () => {
    const r = roundTrip("メモ.txt", new Uint8Array([9]));

    expect(r.name).toBe("メモ.txt");
    expect([...r.data]).toEqual([9]);
  });
});
