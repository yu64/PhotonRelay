"""frame パケットの往復と検査のテスト。"""

import zlib

import pytest
from photonrelay import frame


def test_round_trip():
    # 準備
    packet = frame.Packet(
        frame.FILE_DATA_TYPE, 0x1234, 0xDEADBEEF, 120, 30000, b"hello"
    )
    # 実行
    decoded = frame.decode(frame.encode(packet))
    # 確認
    assert decoded == packet


def test_crc_broken():
    # 準備: 末尾1バイトを壊す
    data = bytearray(
        frame.encode(frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b"abc"))
    )
    data[-1] ^= 0xFF
    # 実行・確認
    with pytest.raises(ValueError):
        frame.decode(bytes(data))


def test_too_short():
    # 実行・確認
    with pytest.raises(ValueError):
        frame.decode(b"\x01\x00")


def test_k_over_two_bytes():
    # 準備: K は 4 バイトなので、65535 を超えても往復する
    packet = frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 70000, 4, b"abc")
    # 実行・確認
    assert frame.decode(frame.encode(packet)) == packet


def test_old_magic_rejected():
    # 準備: 古い並び（magic 0x01）の封書を、crc だけ合わせて作る
    body = bytearray(frame.encode(frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b"abc"))[:-4])
    body[0] = 0x01
    data = bytes(body) + (zlib.crc32(body) & 0xFFFFFFFF).to_bytes(4, "big")
    # 実行・確認
    with pytest.raises(ValueError):
        frame.decode(data)
