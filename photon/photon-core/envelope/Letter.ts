import { crc32 } from "photon-core/util/Crc32";

// 封書（設計書 §9）の TS 実装。FRAME の封筒が1枚ずつ使う。
// ヘッダ: magic(B) data_type(I) session_id(H) seed(I) K(I) total_len(I) + payload + crc32(I)。
// data_type は中身の種類の名前（UTF-8）の crc32。photonrelay/frame.py の type(B) を置き換えたので、Python 版とはまだ合わない。
// すべてネットワークバイトオーダ（ビッグエンディアン）。

export interface Letter
{
  readonly data_type: number;
  readonly session_id: number;
  readonly seed: number;
  readonly k: number;
  readonly total_len: number;
  readonly payload: Uint8Array;
}

const MAGIC_VERSION = 0x02;
const HEADER_SIZE = 19;
const CRC_SIZE = 4;

// 封書をバイト列へ。
export function encode(letter: Letter): Uint8Array
{
  const out = new Uint8Array(HEADER_SIZE + letter.payload.length + CRC_SIZE);
  const dv = new DataView(out.buffer);
  dv.setUint8(0, MAGIC_VERSION);
  dv.setUint32(1, letter.data_type >>> 0, false);
  dv.setUint16(5, letter.session_id, false);
  dv.setUint32(7, letter.seed >>> 0, false);
  dv.setUint32(11, letter.k, false);
  dv.setUint32(15, letter.total_len, false);
  out.set(letter.payload, HEADER_SIZE);
  const bodyLen = HEADER_SIZE + letter.payload.length;
  dv.setUint32(bodyLen, crc32(out.subarray(0, bodyLen)), false);
  return out;
}

// バイト列を封書へ。長さ・crc・magic を検査する。
export function decode(data: Uint8Array): Letter
{
  if(data.length < HEADER_SIZE + CRC_SIZE)
  {
    throw new Error("フレームが短すぎる");
  }
  const bodyLen = data.length - CRC_SIZE;
  const dv = new DataView(data.buffer, data.byteOffset, data.length);
  if(crc32(data.subarray(0, bodyLen)) !== dv.getUint32(bodyLen, false))
  {
    throw new Error("crc32 不一致");
  }
  if(dv.getUint8(0) !== MAGIC_VERSION)
  {
    throw new Error("magic/version 不一致");
  }
  return {
    data_type: dv.getUint32(1, false),
    session_id: dv.getUint16(5, false),
    seed: dv.getUint32(7, false),
    k: dv.getUint32(11, false),
    total_len: dv.getUint32(15, false),
    payload: data.slice(HEADER_SIZE, bodyLen),
  };
}
