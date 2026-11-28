// photon-core の入り口。import * as Photon from "photon-core" で使う。
// React も2次元コードの部品も知らない。
export { DataFormat } from "photon-core/DataFormat";
export { EnvelopeFormat } from "photon-core/EnvelopeFormat";
export type { SplitResult, MergeResult } from "photon-core/EnvelopeFormat";
export { FrameEnvelopeFormat, MAX_SEND_LENGTH } from "photon-core/envelope/FrameEnvelopeFormat";
export type { FrameProgress } from "photon-core/envelope/FrameEnvelopeFormat";
export { UrlEnvelopeFormat } from "photon-core/envelope/UrlEnvelopeFormat";
export { TextDataFormat } from "photon-core/data/TextDataFormat";
export { FileDataFormat } from "photon-core/data/FileDataFormat";
export type { FileContent } from "photon-core/data/FileDataFormat";
export { BytesDataFormat } from "photon-core/data/BytesDataFormat";
export type {
  CodeFormat,
  SvgImage,
  Detected,
  Point,
} from "photon-core/CodeFormat";
export { createCodes } from "photon-core/createCodes";
export type { CodeResult } from "photon-core/createCodes";
