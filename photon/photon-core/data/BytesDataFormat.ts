import type { DataFormat } from "photon-core/DataFormat";
import type { EnvelopeFormat } from "photon-core/EnvelopeFormat";

// バイト列そのもの。名前などは付けず、本体にそのまま入れる。種類と、入れる封筒は作るときに決める。
// 受け取る側が本体をそのまま使う（stage-0 が zip として開く、など）ときに使う。
export class BytesDataFormat<TProgress> implements DataFormat<Uint8Array, TProgress>
{
  public readonly type: string;
  public readonly envelope: EnvelopeFormat<TProgress>;

  public constructor(type: string, envelope: EnvelopeFormat<TProgress>)
  {
    this.type = type;
    this.envelope = envelope;
  }

  public encode(content: Uint8Array): Uint8Array
  {
    return content;
  }

  // 受け取った本体を写して返す（呼んだ側が書き換えても、封筒の中に響かないように）。
  public decode(body: Uint8Array): Uint8Array
  {
    return body.slice();
  }
}
