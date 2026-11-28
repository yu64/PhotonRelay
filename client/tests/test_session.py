"""セッション識別子とハッシュのテスト（設計書 §5, §8）。"""

import struct

import pytest

from photonrelay import frame, session


def test_session_id_bound_fits_frame(monkeypatch):
    # 準備: secrets.randbelow を差し替え、渡された上限を覚えて上限-1 を返す
    bounds = []

    def fake_randbelow(n):
        bounds.append(n)
        return n - 1

    monkeypatch.setattr(session.secrets, "randbelow", fake_randbelow)

    # 実行
    sid = session.create_session_id()

    # 確認: 上限は frame の session_id（16bit）にちょうど合う 1 << 16
    assert bounds == [1 << 16]
    assert sid == 0xFFFF
    packet = frame.Packet(frame.FILE_DATA_TYPE, sid, 0, 1, 1, b"x")
    assert frame.decode(frame.encode(packet)).session_id == sid
    with pytest.raises(struct.error):
        frame.encode(frame.Packet(frame.FILE_DATA_TYPE, bounds[0], 0, 1, 1, b"x"))


def test_to_sha256_known_values():
    # 実行・確認: よく知られた値の SHA256 を小文字の16進で返す
    assert session.to_sha256(b"") == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    assert session.to_sha256(b"abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
