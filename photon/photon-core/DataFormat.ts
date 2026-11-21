import { EnvelopeFormat } from "photon-core/EnvelopeFormat";
import { TextDataFormat } from "photon-core/data/TextDataFormat";
import { FileDataFormat } from "photon-core/data/FileDataFormat";

// 値と、封筒に入れる本体のバイト列とを変換する形式。
// どの封筒に入れるかも形式が決める。
export interface DataFormat<TContent, TProgress>
{
  // 中身の種類。封筒に書いておき、受け取ったときにどの形式で戻すかを決める。
  // 中身の違う形式とはぶつからない文字列にする。
  // 同じ中身を設定の違う封筒に入れるときは、同じ種類を使ってよい。
  readonly type: string;
  readonly envelope: EnvelopeFormat<TProgress>;
  encode(content: TContent): Uint8Array;
  decode(body: Uint8Array): TContent | null;
}

// 用意している形式。
// 同じフレームの封筒（EnvelopeFormat.Frame）に入れるので、
// 読む側の merger も1つで済む。
// 型の DataFormat と同じ名前で、Photon.DataFormat.Text のように使う。
export const DataFormat = {
  Text: new TextDataFormat("photon.text", EnvelopeFormat.Frame),
  File: new FileDataFormat("photon.file", EnvelopeFormat.Frame),
} as const;
