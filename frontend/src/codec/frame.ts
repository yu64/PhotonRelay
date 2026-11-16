// PhotonRelay フレーム（設計書 §9）の TS 実装。photonrelay/frame.py と同一仕様。
// ヘッダ: magic(B) type(B) session_id(H) seed(I) K(H) total_len(I) + payload + crc32(I)。
// すべてネットワークバイトオーダ（ビッグエンディアン）。

export const PacketType = { DATA: 0, CTRL: 1 } as const;
export type PacketType = (typeof PacketType)[keyof typeof PacketType];

export interface Packet
{
  readonly type: number;
  readonly session_id: number;
  readonly seed: number;
  readonly k: number;
  readonly total_len: number;
  readonly payload: Uint8Array;
}

const MAGIC_VERSION = 0x01;
const HEADER_SIZE = 14;
const CRC_SIZE = 4;

let crcTable: Uint32Array | null = null;

// zlib 互換の CRC-32（多項式 0xEDB88320）。
function crc32(bytes: Uint8Array): number
{
  if(crcTable === null)
  {
    crcTable = new Uint32Array(256);
    for(let n = 0; n < 256; n++)
    {
      let c = n;
      for(let k = 0; k < 8; k++)
      {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for(let i = 0; i < bytes.length; i++)
  {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// パケットをバイト列へ。
export function encode(packet: Packet): Uint8Array
{
  const out = new Uint8Array(HEADER_SIZE + packet.payload.length + CRC_SIZE);
  const dv = new DataView(out.buffer);
  dv.setUint8(0, MAGIC_VERSION);
  dv.setUint8(1, packet.type);
  dv.setUint16(2, packet.session_id, false);
  dv.setUint32(4, packet.seed >>> 0, false);
  dv.setUint16(8, packet.k, false);
  dv.setUint32(10, packet.total_len, false);
  out.set(packet.payload, HEADER_SIZE);
  const bodyLen = HEADER_SIZE + packet.payload.length;
  dv.setUint32(bodyLen, crc32(out.subarray(0, bodyLen)), false);
  return out;
}

// バイト列をパケットへ。長さ・crc・magic を検査する。
export function decode(data: Uint8Array): Packet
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
    type: dv.getUint8(1),
    session_id: dv.getUint16(2, false),
    seed: dv.getUint32(4, false),
    k: dv.getUint16(8, false),
    total_len: dv.getUint32(10, false),
    payload: data.slice(HEADER_SIZE, bodyLen),
  };
}
