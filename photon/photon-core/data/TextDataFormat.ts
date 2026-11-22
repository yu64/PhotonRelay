import type { DataFormat } from "photon-core/DataFormat";
import type { EnvelopeFormat } from "photon-core/EnvelopeFormat";

// 文字列。種類と、入れる封筒は作るときに決める。
export class TextDataFormat<TProgress> implements DataFormat<string, TProgress>
{
  public readonly type: string;
  public readonly envelope: EnvelopeFormat<TProgress>;

  public constructor(type: string, envelope: EnvelopeFormat<TProgress>)
  {
    this.type = type;
    this.envelope = envelope;
  }

  // 対になっていないサロゲートは U+FFFD になる。
  public encode(content: string): Uint8Array
  {
    return new TextEncoder().encode(content);
  }

  // UTF-8 として読めなければ null。
  // 先頭の BOM（U+FEFF）も中身として残す。送った文字列と同じにするため。
  public decode(body: Uint8Array): string | null
  {
    try
    {
      const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
      return decoder.decode(body);
    }
    catch
    {
      return null;
    }
  }
}
