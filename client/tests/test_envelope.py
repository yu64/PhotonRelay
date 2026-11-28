"""封筒と保存名の安全化。"""

import os

import pytest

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


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("CON", "_CON"),
        ("nul", "_nul"),
        ("Aux.txt", "_Aux.txt"),
        ("PRN.tar.gz", "_PRN.tar.gz"),
        ("com3.txt", "_com3.txt"),
        ("LPT1.log", "_LPT1.log"),
        ("COM¹.txt", "_COM¹.txt"),
        ("CON .txt", "_CON .txt"),
        ("conin$", "_conin$"),
    ],
)
def test_safe_file_name_avoids_windows_reserved_names(name, expected):
    # 実行
    safe = envelope.to_safe_file_name(name)

    # 確認: 拡張子の前が装置の名前なら、どの OS でも同じように頭に _ を付ける
    assert safe == expected


@pytest.mark.parametrize("name", ["CONSOLE.txt", "COM10.txt", "LPT.txt", "my CON.txt", "con_1.txt"])
def test_safe_file_name_keeps_names_like_reserved(name):
    # 実行・確認: 装置の名前に似ているだけの名前は変えない
    assert envelope.to_safe_file_name(name) == name


@pytest.mark.parametrize("name", ["CON." + "b" * 300, "CON" + " " * 200 + "x.txt"])
def test_safe_file_name_avoids_reserved_name_after_cut(name):
    # 実行
    safe = envelope.to_safe_file_name(name)

    # 確認: 長さを切ったあとに装置の名前になっても避け、長さも上限に収める
    assert safe.startswith("_CON")
    assert len(safe.encode("utf-8")) <= envelope.MAX_FILE_NAME_BYTES


def test_unique_path_does_not_overwrite(tmp_path):
    # 準備
    first = tmp_path / "a.txt"
    first.write_bytes(b"x")
    (tmp_path / "a (1).txt").write_bytes(b"y")

    # 実行
    path = envelope.to_unique_path(str(first))

    # 確認
    assert os.path.basename(path) == "a (2).txt"
