"""受信の途中でカメラが止まっても、集めかけを捨てずに続けること（カメラ無し）。

USB カメラが一瞬抜ける・省電力で止まる・別のアプリに掴まれる、と read が続けて失敗する。
噴水符号なので、カメラを開き直せば続きから集められる。窓は出さない。
"""

import os
import sys

import cv2
import numpy as np
import pytest

from photonrelay import envelope, fountain, frame, optical, qrio

SESSION_ID = 7


class _FakeCamera:
    # 決めた順に絵か失敗（None）を返す偽のカメラ。並びを使い切ったら失敗を返し続ける
    def __init__(self, script):
        self.script = list(script)
        self.reads = 0
        self.fails = 0
        self.released = False

    def set(self, *args):
        return True

    def read(self):
        self.reads += 1
        item = self.script.pop(0) if self.script else None
        if item is None:
            self.fails += 1
            return False, None
        return True, item.copy()

    def release(self):
        self.released = True


class _Encoded:
    # 本物の Python の送信と同じ組み立て（封筒・block 256・frame・QR）で絵を作る
    def __init__(self, data, name):
        self.data = data
        self.encoder = fountain.Encoder(envelope.wrap(name, data), optical.DEFAULT_SEND_BLOCK)

    def to_wire(self, seed):
        packet = frame.Packet(
            frame.FILE_DATA_TYPE,
            SESSION_ID,
            seed,
            self.encoder.k,
            self.encoder.total_len,
            self.encoder.symbol(seed),
        )
        return frame.encode(packet)

    def to_image(self, seed):
        gray = np.array(qrio.encode(self.to_wire(seed)))
        return cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)

    def to_need(self):
        # seed 0 から順に流したとき、復元し終えるまでの枚数
        decoder = fountain.Decoder(self.encoder.k, self.encoder.total_len)
        seed = 0
        while not decoder.is_done():
            packet = frame.decode(self.to_wire(seed))
            decoder.add_symbol(packet.seed, packet.payload)
            seed += 1
        return seed


@pytest.fixture
def screen(monkeypatch):
    # 準備: 窓は出さない。押したキーと待った秒を記録する
    state = {"keys": [], "sleeps": [], "key": lambda: -1}
    monkeypatch.setattr(optical.cv2, "namedWindow", lambda *args: None)
    monkeypatch.setattr(optical.cv2, "imshow", lambda *args: None)
    monkeypatch.setattr(optical.cv2, "destroyAllWindows", lambda: None)
    monkeypatch.setattr(optical.cv2, "getWindowProperty", lambda *args: 1.0)

    def wait_key(ms):
        key = state["key"]()
        state["keys"].append(key)
        return key

    monkeypatch.setattr(optical.cv2, "waitKey", wait_key)
    monkeypatch.setattr(optical.time, "sleep", lambda s: state["sleeps"].append(s))
    return state


def _use_cameras(monkeypatch, scripts):
    # 開くたびに次の偽のカメラを渡す。用意した数より多く開いたら失敗にする
    cameras = [_FakeCamera(s) for s in scripts]
    opened = []

    def video_capture(index):
        if len(opened) == len(cameras):
            raise AssertionError("用意したより多くカメラを開いた")
        opened.append(cameras[len(opened)])
        return opened[-1]

    monkeypatch.setattr(optical.cv2, "VideoCapture", video_capture)
    return opened


def test_reopens_camera_and_keeps_collected(tmp_path, monkeypatch, screen, capsys):
    # 準備: 途中までの絵のあと 200 回読めなくなるカメラと、開き直したあとに残りだけを返すカメラ。
    # 残りは K-1 枚にして、集めかけを捨てていたら揃わないようにする
    sent = _Encoded(os.urandom(3000), "a.bin")
    need = sent.to_need()
    k = sent.encoder.k
    split = need - (k - 1)
    assert split > 0
    first = [sent.to_image(s) for s in range(split)] + [None] * 200
    second = [sent.to_image(s) for s in range(split, need)]
    opened = _use_cameras(monkeypatch, [first, second])
    out = tmp_path / "out.bin"

    # 実行
    optical.receive(str(out), 0, 1920, 1080)

    # 確認: 開き直して、最後まで復元して保存する。止まったカメラは放し、間を空けてから開き直す
    assert out.read_bytes() == sent.data
    assert len(opened) == 2
    assert opened[0].released
    assert opened[1].released
    assert len(screen["sleeps"]) == 1
    assert screen["sleeps"][0] > 0
    printed = capsys.readouterr().out
    assert "開き直す" in printed
    printed.encode("cp932")


def test_stops_with_message_when_camera_never_reads(tmp_path, monkeypatch, screen):
    # 準備: 最初から1コマも読めないカメラ（--cam の番号違いなど）
    opened = _use_cameras(monkeypatch, [[]])

    # 実行・確認: トレースバックではなく、文字の終了コードで止まる（表示されて 1 で終わる）
    with pytest.raises(SystemExit) as stopped:
        optical.receive(str(tmp_path / "out.bin"), 0, 1920, 1080)
    message = stopped.value.code
    assert isinstance(message, str)
    assert "--cam" in message
    message.encode("cp932")
    assert len(opened) == 1
    assert opened[0].released
    assert not (tmp_path / "out.bin").exists()


def test_q_stops_while_reads_fail(tmp_path, monkeypatch, screen, capsys):
    # 準備: 1コマ読めたあと読めなくなり、5 回失敗したところで q を押す
    sent = _Encoded(os.urandom(3000), "a.bin")
    opened = _use_cameras(monkeypatch, [[sent.to_image(0)]])
    screen["key"] = lambda: ord("q") if opened[0].fails >= 5 else -1

    # 実行
    optical.receive(str(tmp_path / "out.bin"), 0, 1920, 1080)

    # 確認: 失敗が続いているあいだでも止まり、保存しない
    assert "中断した。" in capsys.readouterr().out
    assert opened[0].fails == 5
    assert opened[0].released
    assert not (tmp_path / "out.bin").exists()


def test_closing_window_stops_while_reads_fail(tmp_path, monkeypatch, screen, capsys):
    # 準備: 最初から読めず、3 回失敗したところで窓を × で閉じる
    opened = _use_cameras(monkeypatch, [[]])
    monkeypatch.setattr(
        optical.cv2,
        "getWindowProperty",
        lambda *args: 0.0 if opened[0].fails >= 3 else 1.0,
    )

    # 実行
    optical.receive(str(tmp_path / "out.bin"), 0, 1920, 1080)

    # 確認: 止まって、保存しない
    assert "中断した。" in capsys.readouterr().out
    assert opened[0].fails == 3
    assert not (tmp_path / "out.bin").exists()


def test_ctrl_c_stops_while_reopening(tmp_path, monkeypatch, screen, capsys):
    # 準備: 1コマ読めたあと止まるカメラ。開き直すのを待っているあいだに Ctrl+C を押す
    sent = _Encoded(os.urandom(3000), "a.bin")
    opened = _use_cameras(monkeypatch, [[sent.to_image(0)]])

    def interrupted(seconds):
        raise KeyboardInterrupt

    monkeypatch.setattr(optical.time, "sleep", interrupted)
    out = tmp_path / "out.bin"
    monkeypatch.setattr(sys, "argv", ["relay.py", "receive", "--out", str(out)])

    # 実行
    optical.main()

    # 確認: トレースバックを出さずに止まり、カメラを放す
    assert capsys.readouterr().out.rstrip().endswith("中断した。")
    assert opened[0].released
    assert not out.exists()
