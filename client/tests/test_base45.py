"""base45 の往復と、戻せない文字列のテスト（Web 側の Base45.test.ts と同じ例）。"""

import pytest

from photonrelay import base45

# RFC 9285 の例
RFC_CASES = [
    (b"AB", "BB8"),
    (b"Hello!!", "%69 VD92EX0"),
    (b"base-45", "UJCLQE7W581"),
    (b"ietf!", "QED8WEX0"),
]


@pytest.mark.parametrize("plain, encoded", RFC_CASES)
def test_rfc_examples(plain, encoded):
    # 実行・確認: RFC の例どおりになり、戻せる
    assert base45.encode(plain) == encoded
    assert base45.decode(encoded) == plain


def test_all_bytes_round_trip():
    # 準備: 0〜255 の全バイトと、奇数の長さ
    data = bytes(i % 256 for i in range(257))
    # 実行・確認
    assert base45.decode(base45.encode(data)) == data


def test_only_alphanumeric_mode_chars():
    # 実行・確認: QR の英数字モードで使える文字だけになる
    text = base45.encode(bytes(range(255, -1, -1)))
    assert set(text) <= set(base45.ALPHABET)


def test_empty():
    assert base45.encode(b"") == ""
    assert base45.decode("") == b""


@pytest.mark.parametrize("text", ["bb8", "BB8B", ":::", "::"])
def test_invalid(text):
    # 使えない文字・3 で割って 1 余る長さ・2 バイトや 1 バイトに収まらない値
    with pytest.raises(ValueError):
        base45.decode(text)


# 長さごとの例（偶数・奇数で最後の 1 バイトの扱いが変わる）と、1 バイト・2 バイトの最大値
LENGTH_CASES = [
    (b"\x00", "00"),
    (b"\xff", "U5"),
    (b"\xff\xff", "FGW"),
    (b"\x00\x00\x00", "00000"),
    (b"\xff\xff\xff\xff", "FGWFGW"),
]


@pytest.mark.parametrize("plain, encoded", LENGTH_CASES)
def test_length_and_max_values(plain, encoded):
    # 実行・確認: 長さ 1・3・4 や最大値でも決まった文字になり、戻せる
    assert base45.encode(plain) == encoded
    assert base45.decode(encoded) == plain


@pytest.mark.parametrize("text", ["0", "0000000"])
def test_invalid_length(text):
    # 実行・確認: 3 で割って 1 余る長さ（4 以外）も戻せない
    with pytest.raises(ValueError):
        base45.decode(text)


@pytest.mark.parametrize("text", ["V5", "GGW"])
def test_value_just_over_limit(text):
    # 準備: "V5" は 256（1 バイトを 1 つ超える）、"GGW" は 65536（2 バイトを 1 つ超える）
    # 実行・確認: ちょうど上限の "U5"・"FGW" は戻せ（上の例）、1 つ超えると戻せない
    with pytest.raises(ValueError):
        base45.decode(text)
