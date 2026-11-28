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


def _seal(body):
    # 本体に正しい crc32 を付けて、封書の形にする
    return bytes(body) + (zlib.crc32(body) & 0xFFFFFFFF).to_bytes(4, "big")


def test_empty_payload_round_trip():
    # 準備: payload 0 バイト（ヘッダ＋crc ちょうどの長さ）
    packet = frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b"")
    data = frame.encode(packet)

    # 実行
    decoded = frame.decode(data)

    # 確認
    assert len(data) == 19 + 4
    assert decoded == packet


def test_one_byte_short_rejected():
    # 準備: ヘッダ＋crc より1バイト短い。crc は合わせておく
    body = frame.encode(frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b""))[:-4]
    data = _seal(body[:-1])

    # 実行・確認
    with pytest.raises(ValueError, match="短すぎる"):
        frame.decode(data)


@pytest.mark.parametrize("delta", [1, -1])
def test_crc_off_by_one_rejected(delta):
    # 準備: 書かれた crc が正しい値より大きい場合と小さい場合
    data = frame.encode(frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b"abc"))
    crc = int.from_bytes(data[-4:], "big")
    data = data[:-4] + ((crc + delta) & 0xFFFFFFFF).to_bytes(4, "big")

    # 実行・確認
    with pytest.raises(ValueError, match="crc32"):
        frame.decode(data)


def test_newer_magic_rejected():
    # 準備: 今より新しい magic（0x03）の封書を、crc だけ合わせて作る
    body = bytearray(frame.encode(frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b"abc"))[:-4])
    body[0] = 0x03
    data = _seal(body)

    # 実行・確認
    with pytest.raises(ValueError, match="magic"):
        frame.decode(data)


def test_crc_all_ones_round_trip():
    # 準備: 本体の crc32 がちょうど 0xFFFFFFFF になるように payload の末尾を選んだもの
    packet = frame.Packet(frame.FILE_DATA_TYPE, 1, 2, 3, 4, b"abJcy)5")

    # 実行
    data = frame.encode(packet)
    decoded = frame.decode(data)

    # 確認
    assert zlib.crc32(data[:-4]) == 0xFFFFFFFF
    assert data[-4:] == b"\xff\xff\xff\xff"
    assert decoded == packet


def test_to_data_type_crc_all_ones():
    # 準備: crc32 がちょうど 0xFFFFFFFF になる名前
    name = "photon.x0E(a4"

    # 実行
    data_type = frame.to_data_type(name)

    # 確認
    assert zlib.crc32(name.encode("utf-8")) == 0xFFFFFFFF
    assert data_type == 0xFFFFFFFF
