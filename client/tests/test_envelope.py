"""封筒と保存名の安全化。"""

import os

from photonrelay import envelope


def test_wrap_unwrap_roundtrip_with_utf8_name():
    # 準備
    data = bytes(range(256))

    # 実行
    name, got = envelope.unwrap(envelope.wrap("報告書.pdf", data))

    # 確認
    assert name == "報告書.pdf"
    assert got == data


def test_unwrap_short_or_truncated_blob():
    # 準備・実行・確認: 2B 未満は名前なし、名前長が実データより長くても落ちない
    assert envelope.unwrap(b"\x00") == ("", b"\x00")
    assert envelope.unwrap(b"\x00\x09ab") == ("ab", b"")


def test_safe_file_name_strips_paths_and_bad_chars():
    # 準備・実行・確認: 親ディレクトリ参照・絶対パス・禁止文字を落とす
    assert envelope.to_safe_file_name("../../etc/passwd") == "passwd"
    assert envelope.to_safe_file_name("C:\\Windows\\evil.dll") == "evil.dll"
    assert envelope.to_safe_file_name('a<b>:c?.txt') == "abc.txt"
    assert envelope.to_safe_file_name("..") == "result.bin"
    assert envelope.to_safe_file_name("") == "result.bin"
    assert envelope.to_safe_file_name("写真.png") == "写真.png"


def test_unique_path_does_not_overwrite(tmp_path):
    # 準備
    first = tmp_path / "a.txt"
    first.write_bytes(b"x")
    (tmp_path / "a (1).txt").write_bytes(b"y")

    # 実行
    path = envelope.to_unique_path(str(first))

    # 確認
    assert os.path.basename(path) == "a (2).txt"
