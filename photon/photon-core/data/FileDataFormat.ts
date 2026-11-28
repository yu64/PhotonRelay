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

// 名前の長さ nameLen を入れる部分のバイト数。
const NAME_LENGTH_SIZE = 2;

// nameLen（2バイト）で表せる長さまで。
const MAX_NAME_LENGTH = 0xffff;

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
    if(nameBytes.length > MAX_NAME_LENGTH)
    {
      throw new Error(
        `ファイル名が長すぎる（UTF-8 で ${nameBytes.length} バイト。上限は ${MAX_NAME_LENGTH} バイト）`
      );
    }
    const out = new Uint8Array(NAME_LENGTH_SIZE + nameBytes.length + content.data.length);
    new DataView(out.buffer).setUint16(0, nameBytes.length, false);
    out.set(nameBytes, NAME_LENGTH_SIZE);
    out.set(content.data, NAME_LENGTH_SIZE + nameBytes.length);
    return out;
  }

  public decode(body: Uint8Array): FileContent | null
  {
    if(body.length < NAME_LENGTH_SIZE)
    {
      return { name: "", data: body.slice() };
    }
    const view = new DataView(body.buffer, body.byteOffset, body.length);
    const nameLen = view.getUint16(0, false);
    // nameLen が本体の残りより長くても、読める所まで返す。
    // Python 版の unwrap と同じく、壊れていても読める範囲は返すため。
    const end = Math.min(NAME_LENGTH_SIZE + nameLen, body.length);
    // 名前の UTF-8 が壊れていれば、
    // TextDataFormat と同じく戻せないものとして null にする。
    try
    {
      const nameBytes = body.subarray(NAME_LENGTH_SIZE, end);
      const name = new TextDecoder("utf-8", { fatal: true }).decode(nameBytes);
      // 大きなファイルで本体の写しを作らないよう、data は本体の上をそのまま指す。
      // 返した data は本体と同じバイトなので、呼んだ側は書き換えないこと。
      // ただし SharedArrayBuffer の上の本体は、new Blob([data]) に渡せるよう写す。
      const data = (isOnArrayBuffer(body) ? body.subarray(end) : body.slice(end));
      return { name, data };
    }
    catch
    {
      return null;
    }
  }
}

function isOnArrayBuffer(bytes: Uint8Array): bytes is Uint8Array<ArrayBuffer>
{
  return bytes.buffer instanceof ArrayBuffer;
}
