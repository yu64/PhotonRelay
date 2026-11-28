"""送れる大きさの上限。Web の送信（photon-core の MAX_SEND_LENGTH）と同じ 1MiB。

Web の受信は大きいほど復号が遅く、16MiB を超えると全部の封書を黙って読み捨てる。
なので Python の送信も、上限を超えたら窓を開く前に止める。Web との一致は parity/ で見る。
"""

import sys

import pytest

from photonrelay import optical


class _WindowOpened(Exception):
    # 窓を開こうとしたところで send を止めるための印
    pass


def _send(path):
    optical.send(str(path), 10.0, 1, optical.qrio.Ecc.M, 6, False, None)


@pytest.fixture
def opened(monkeypatch):
    # 準備: 窓を開こうとしたら記録して止める（画面は出さない）
    calls = []

    def named_window(*args):
        calls.append(args)
        raise _WindowOpened()

    monkeypatch.setattr(optical.cv2, "namedWindow", named_window)
    return calls


def test_send_limit_is_one_mib():
    # 確認: Web の送信の上限（photon-core の MAX_SEND_LENGTH）と同じ 1MiB
    assert optical.MAX_SEND_LENGTH == 1024 * 1024


def test_send_stops_before_the_window_when_too_large(tmp_path, opened):
    # 準備: 上限を1バイト超えるファイル
    path = tmp_path / "big.bin"
    path.write_bytes(bytes(1024 * 1024 + 1))

    # 実行・確認: 窓を開かず、0 以外の終了コードで止まる
    with pytest.raises(SystemExit) as stopped:
        _send(path)
    assert stopped.value.code not in (0, None)
    assert opened == []


def test_send_tells_the_size_and_the_limit(tmp_path, monkeypatch, opened):
    # 準備: 上限を超えるファイルを、コマンドの形で送る
    path = tmp_path / "big.bin"
    path.write_bytes(bytes(1024 * 1024 + 1))
    monkeypatch.setattr(sys, "argv", ["relay.py", "send", "--in", str(path)])

    # 実行: トレースバックではなく、文字の終了コード（表示されて 1 で終わる）で止まる
    with pytest.raises(SystemExit) as stopped:
        optical.main()

    # 確認: 大きさと上限が分かり、Windows の cp932 コンソールでも出せる
    message = stopped.value.code
    assert isinstance(message, str)
    assert "1048577" in message
    assert "1048576" in message
    message.encode("cp932")
    assert opened == []


def test_send_opens_the_window_at_the_limit(tmp_path, opened):
    # 準備: ちょうど上限のファイル
    path = tmp_path / "limit.bin"
    path.write_bytes(bytes(1024 * 1024))

    # 実行・確認: 上限ちょうどは送る（窓を開くところまで進む）
    with pytest.raises(_WindowOpened):
        _send(path)
    assert len(opened) == 1
