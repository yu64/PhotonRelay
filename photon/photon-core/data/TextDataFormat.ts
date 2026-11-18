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

  encode(_content: string): Uint8Array
  {
    throw new Error("未実装");
  }

  decode(_body: Uint8Array): string | null
  {
    throw new Error("未実装");
  }
}
