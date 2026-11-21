import type { DataFormat } from "photon-core/DataFormat";
import type { EnvelopeFormat } from "photon-core/EnvelopeFormat";

// ファイルの形式で運ぶ中身。
export interface FileContent
{
  readonly name: string;
  // ArrayBuffer の上のもの（SharedArrayBuffer ではない）にする。
  // そのまま new Blob([data]) に渡せるようにするため。
  readonly data: Uint8Array<ArrayBuffer>;
}

// nameLen（2バイト）で表せる長さまで。
const MaxNameLength = 0xffff;

// ファイル名とデータ。種類と、入れる封筒は作るときに決める。
// 本体: [nameLen(2B, ビッグエンディアン)][name(UTF-8)][data]。
// 拡張子込みの名前を運び、受信側が元の名前で保存できるようにする。
export class FileDataFormat<TProgress> implements DataFormat<FileContent, TProgress>
{
  public readonly type: string;
  public readonly envelope: EnvelopeFormat<TProgress>;

  public constructor(type: string, envelope: EnvelopeFormat<TProgress>)
  {
    this.type = type;
    this.envelope = envelope;
  }

  public encode(content: FileContent): Uint8Array
  {
    const nameBytes = new TextEncoder().encode(content.name);
    if(nameBytes.length > MaxNameLength)
    {
      throw new Error(
        `ファイル名が長すぎる（UTF-8 で ${nameBytes.length} バイト。上限は ${MaxNameLength} バイト）`
      );
    }
    const out = new Uint8Array(2 + nameBytes.length + content.data.length);
    new DataView(out.buffer).setUint16(0, nameBytes.length, false);
    out.set(nameBytes, 2);
    out.set(content.data, 2 + nameBytes.length);
    return out;
  }

  public decode(body: Uint8Array): FileContent | null
  {
    if(body.length < 2)
    {
      return { name: "", data: body.slice() };
    }
    const view = new DataView(body.buffer, body.byteOffset, body.length);
    const nameLen = view.getUint16(0, false);
    const end = Math.min(2 + nameLen, body.length);
    // 名前の UTF-8 が壊れていれば、
    // TextDataFormat と同じく戻せないものとして null にする。
    let name: string;
    try
    {
      const nameBytes = body.subarray(2, end);
      name = new TextDecoder("utf-8", { fatal: true }).decode(nameBytes);
    }
    catch
    {
      return null;
    }
    return { name, data: body.slice(end) };
  }
}
