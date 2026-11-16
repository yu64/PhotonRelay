"""frame パケットの往復と検査のテスト。"""

import pytest
from photonrelay import frame


def test_round_trip():
    # 準備
    packet = frame.Packet(
        frame.PacketType.DATA, 0x1234, 0xDEADBEEF, 120, 30000, b"hello"
    )
    # 実行
    decoded = frame.decode(frame.encode(packet))
    # 確認
    assert decoded == packet


def test_crc_broken():
    # 準備: 末尾1バイトを壊す
    data = bytearray(
        frame.encode(frame.Packet(frame.PacketType.DATA, 1, 2, 3, 4, b"abc"))
    )
    data[-1] ^= 0xFF
    # 実行・確認
    with pytest.raises(ValueError):
        frame.decode(bytes(data))


def test_too_short():
    # 実行・確認
    with pytest.raises(ValueError):
        frame.decode(b"\x01\x00")
