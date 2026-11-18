import type { EnvelopeFormat } from "photon-core/EnvelopeFormat";
import { TextDataFormat } from "photon-core/data/TextDataFormat";
import { FileDataFormat } from "photon-core/data/FileDataFormat";
import { FrameEnvelopeFormat } from "photon-core/envelope/FrameEnvelopeFormat";

// 値と、封筒に入れる本体のバイト列とを変換する形式。どの封筒に入れるかも形式が決める。
export interface DataFormat<TContent, TProgress>
{
  // 中身の種類。封筒に書いておき、受け取ったときにどの形式で戻すかを決める。他の形式とぶつからない文字列にする。
  readonly type: string;
  readonly envelope: EnvelopeFormat<TProgress>
  encode(content: TContent): Uint8Array;
  decode(body: Uint8Array): TContent | null;
}

// 用意している形式。フレームの封筒に入れる。型の DataFormat と同じ名前で、Photon.DataFormat.TEXT のように使う。
export const DataFormat = {
  TEXT: new TextDataFormat("photon.text", FrameEnvelopeFormat),
  FILE: new FileDataFormat("photon.file", FrameEnvelopeFormat),
} as const;
