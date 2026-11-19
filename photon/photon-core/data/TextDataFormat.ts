import type { DataFormat } from "photon-core/DataFormat";
import type { EnvelopeFormat } from "photon-core/EnvelopeFormat";

// 文字列。種類と、入れる封筒は作るときに決める。
export class TextDataFormat<TProgress> implements DataFormat<string, TProgress>
{
  readonly type: string;
  readonly envelope: EnvelopeFormat<TProgress>;

  constructor(type: string, envelope: EnvelopeFormat<TProgress>)
  {
    this.type = type;
    this.envelope = envelope;
  }

  encode(content: string): Uint8Array
  {
    return new TextEncoder().encode(content);
  }

  // UTF-8 として読めなければ null。
  decode(body: Uint8Array): string | null
  {
    try
    {
      return new TextDecoder("utf-8", { fatal: true }).decode(body);
    }
    catch
    {
      return null;
    }
  }
}
