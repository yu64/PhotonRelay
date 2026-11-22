import { crc32 } from "photon-core/util/Crc32";

// 封書（設計書 §9）の TS 実装。FRAME の封筒が1枚ずつ使う。
// ヘッダ: magic(B) data_type(I) session_id(H) seed(I) K(I) total_len(I)。
// その後に payload と crc32(I) が続く。
// data_type は中身の種類の名前（UTF-8）の crc32。
// photonrelay/frame.py の type(B) を置き換えたので、Python 版とはまだ合わない。
// すべてネットワークバイトオーダ（ビッグエンディアン）。
// フィールドの名前は TS の慣習に合わせる。
// 設計書・Python 版の data_type・session_id・total_len を、
// dataType・sessionId・totalLen と書く。

export interface Letter
{
  readonly dataType: number;
  readonly sessionId: number;
  readonly seed: number;
  readonly k: number;
  readonly totalLen: number;
  readonly payload: Uint8Array;
}

const MAGIC_VERSION = 0x02;
const HEADER_SIZE = 19;
const CRC_SIZE = 4;
const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;

// 封書をバイト列へ。
// ヘッダの値が書ける範囲の外なら例外。
// DataView は黙って切り詰めて別の値を書き、受け取る側では気付けないため。
export function encode(letter: Letter): Uint8Array
{
  checkRange("dataType", letter.dataType, MAX_UINT32);
  checkRange("sessionId", letter.sessionId, MAX_UINT16);
  checkRange("seed", letter.seed, MAX_UINT32);
  checkRange("k", letter.k, MAX_UINT32);
  checkRange("totalLen", letter.totalLen, MAX_UINT32);
  const out = new Uint8Array(HEADER_SIZE + letter.payload.length + CRC_SIZE);
  const dv = new DataView(out.buffer);
  dv.setUint8(0, MAGIC_VERSION);
  dv.setUint32(1, letter.dataType, false);
  dv.setUint16(5, letter.sessionId, false);
  dv.setUint32(7, letter.seed, false);
  dv.setUint32(11, letter.k, false);
  dv.setUint32(15, letter.totalLen, false);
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
    dataType: dv.getUint32(1, false),
    sessionId: dv.getUint16(5, false),
    seed: dv.getUint32(7, false),
    k: dv.getUint32(11, false),
    totalLen: dv.getUint32(15, false),
    payload: data.slice(HEADER_SIZE, bodyLen),
  };
}

function checkRange(name: string, value: number, max: number): void
{
  if(!Number.isInteger(value) || value < 0 || value > max)
  {
    throw new Error(`${name} は 0〜${max} の整数にする（${value}）`);
  }
}
