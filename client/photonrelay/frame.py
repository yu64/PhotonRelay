"""光学1フレーム＝1パケットのエンコード・デコード（設計書 §9）。

QR 1枚に 1 つの symbol（パケット）を載せる。ヘッダは固定長・ネットワーク
バイトオーダで、末尾に crc32 を付けて QR の ECC とは別の端点チェックとする。
並びは Web 側の photon-core/envelope/Letter.ts と同じ。
"""

import struct
import zlib
from dataclasses import dataclass


# magic/version
MAGIC_VERSION = 0x02

# ヘッダ: magic(B) data_type(I) session_id(H) seed(I) K(I) total_len(I)
_HEADER_FORMAT = ">BIHIII"
_HEADER_SIZE = struct.calcsize(_HEADER_FORMAT)
_CRC_FORMAT = ">I"
_CRC_SIZE = struct.calcsize(_CRC_FORMAT)


def to_data_type(name):
    # 中身の種類の名前（UTF-8）の crc32 を、封書に書く data_type にする
    return zlib.crc32(name.encode("utf-8")) & 0xFFFFFFFF


# ファイル（名前付きの本体、envelope.wrap の形）の種類。Web 側の DataFormat.FILE と同じ名前
FILE_DATA_TYPE = to_data_type("photon.file")


@dataclass(frozen=True)
class Packet:
    """光学1フレーム分のパケット。"""

    data_type: int
    session_id: int
    seed: int
    k: int
    total_len: int
    payload: bytes


def encode(packet):
    # ヘッダとペイロードを連結し、末尾に crc32 を付ける
    header = struct.pack(
        _HEADER_FORMAT,
        MAGIC_VERSION,
        packet.data_type,
        packet.session_id,
        packet.seed,
        packet.k,
        packet.total_len,
    )
    body = header + packet.payload
    crc = zlib.crc32(body) & 0xFFFFFFFF
    return body + struct.pack(_CRC_FORMAT, crc)


def decode(data):
    # 長さ・crc・magic を検査してからパケットへ復元する
    if len(data) < _HEADER_SIZE + _CRC_SIZE:
        raise ValueError("フレームが短すぎる")
    body = data[:-_CRC_SIZE]
    (crc,) = struct.unpack(_CRC_FORMAT, data[-_CRC_SIZE:])
    if (zlib.crc32(body) & 0xFFFFFFFF) != crc:
        raise ValueError("crc32 不一致")
    magic, data_type, session_id, seed, k, total_len = struct.unpack(
        _HEADER_FORMAT, body[:_HEADER_SIZE]
    )
    if magic != MAGIC_VERSION:
        raise ValueError("magic/version 不一致")
    return Packet(
        data_type, session_id, seed, k, total_len, body[_HEADER_SIZE:]
    )
