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


def test_wrap_accepts_name_of_max_bytes():
    # 準備: 名前の長さは 2B に入る 0xFFFF バイトまで
    name = "a" * 0xFFFF

    # 実行
    got_name, got = envelope.unwrap(envelope.wrap(name, b"xy"))

    # 確認: ちょうど上限は詰められ、元に戻る
    assert got_name == name
    assert got == b"xy"


def test_wrap_rejects_name_over_max_bytes():
    # 準備
    name = "a" * 0x10000

    # 実行・確認: 上限を1つ超えると ValueError（struct の例外ではない）
    with pytest.raises(ValueError):
        envelope.wrap(name, b"")


def test_unwrap_header_only_blob():
    # 実行・確認: ちょうど 2B（名前の長さだけ）は、名前もデータも空
    assert envelope.unwrap(b"\x00\x00") == ("", b"")


def test_safe_file_name_keeps_name_of_max_bytes():
    # 準備: ちょうど 120 バイト。拡張子の前が空白で終わる
    name = "x" * 115 + " .txt"

    # 実行・確認: 上限ちょうどは切らず、そのまま残す
    assert envelope.to_safe_file_name(name) == name


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        # 上限を1つ超える（121 バイト）と、拡張子を残して 120 バイトに切る
        ("x" * 117 + ".txt", "x" * 116 + ".txt"),
        ("x" * 200 + ".txt", "x" * 116 + ".txt"),
        # 拡張子がちょうど 32 バイト（. 込み）なら拡張子として残す
        ("x" * 200 + "." + "e" * 31, "x" * 88 + "." + "e" * 31),
        # 拡張子が 33 バイトなら拡張子とみなさず、名前ごと切る
        ("x" * 200 + "." + "e" * 32, "x" * 120),
    ],
)
def test_safe_file_name_cuts_long_name(name, expected):
    # 実行
    safe = envelope.to_safe_file_name(name)

    # 確認
    assert safe == expected
    assert len(safe.encode("utf-8")) <= 120


def test_unique_path_starts_from_one(tmp_path):
    # 準備
    first = tmp_path / "a.txt"
    first.write_bytes(b"x")

    # 実行
    path = envelope.to_unique_path(str(first))

    # 確認: 番号は (1) から付ける
    assert os.path.basename(path) == "a (1).txt"
