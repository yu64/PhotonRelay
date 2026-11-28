"""送信の block サイズ。Web の受信（EnvelopeFormat.FRAME）は B=256 の封書しか読まない。"""

import sys

import pytest

from photonrelay import optical


def test_send_block_is_the_same_as_web():
    # 確認: Web の EnvelopeFormat.FRAME と同じ 256
    assert optical.DEFAULT_SEND_BLOCK == 256


@pytest.mark.parametrize("block", ["128", "0", "-1"])
def test_send_rejects_other_block(monkeypatch, block):
    # 準備: send は呼ばれたことだけ残す（画面は開かない）
    calls = []
    monkeypatch.setattr(optical, "send", lambda *args: calls.append(args))
    monkeypatch.setattr(sys, "argv", ["relay.py", "send", "--in", "x.bin", "--block", block])

    # 実行・確認: 256 以外の block は選べず、送り始めない
    with pytest.raises(SystemExit):
        optical.main()
    assert calls == []
