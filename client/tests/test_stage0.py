"""手で打つ stage-0（iso/stage0.py）が、QR の断片から zip を戻すこと（カメラ無し）。

cv2.VideoCapture を、決めた順に QR の絵を返す偽物に差し替えて、本物のスクリプトを runpy で動かす。
窓は出さない。照合の答え（input）も差し替える。
"""

import base64
import builtins
import hashlib
import io
import os
import runpy
import zipfile

import cv2
import numpy as np
import pytest
import qrcode

STAGE0 = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "iso", "stage0.py")


class _Exhausted(Exception):
    # 偽のカメラの絵を使い切った（stage-0 が終わらなかった）
    pass


class _FakeCamera:
    # 決めた順に絵を返す偽のカメラ。使い切ったら _Exhausted を投げて止める
    def __init__(self, frames):
        self.frames = list(frames)

    def read(self):
        if not self.frames:
            raise _Exhausted()
        return True, self.frames.pop(0)


def _to_image(text):
    # 文字を QR の絵（BGR）にする
    image = qrcode.make(text, border=4, box_size=4).convert("RGB")
    return cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)


def _make_zip(name, content):
    # 1つのファイルを入れた zip のバイト列を作る
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(name, content)
    return buffer.getvalue()


def _to_texts(raw, total):
    # zip を base64 にして total 個に分け、index|total|payload の文字にする
    text = base64.b64encode(raw).decode()
    size = -(-len(text) // total)
    return [f"{i}|{total}|{text[i * size:(i + 1) * size]}" for i in range(total)]


def _run(monkeypatch, tmp_path, texts, answer):
    # stage-0 を偽のカメラで動かす。input に聞かれたときに出ていた文字を返す
    frames = [_to_image(text) for text in texts]
    shown = []
    printed = []

    def fake_input(prompt=""):
        shown.extend(printed)
        return answer

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(cv2, "VideoCapture", lambda *args: _FakeCamera(frames))
    monkeypatch.setattr(cv2, "imshow", lambda *args: None)
    monkeypatch.setattr(cv2, "waitKey", lambda *args: -1)
    monkeypatch.setattr(builtins, "input", fake_input)
    monkeypatch.setattr(builtins, "print", lambda *args, **kwargs: printed.append(" ".join(map(str, args))))
    runpy.run_path(STAGE0, run_name="__main__")
    return printed, shown


def test_同意したら_SHA_256_を出してから展開する(monkeypatch, tmp_path):
    raw = _make_zip("hello.txt", b"hello stage0")
    texts = _to_texts(raw, 3)

    printed, shown = _run(monkeypatch, tmp_path, texts, "y")

    assert hashlib.sha256(raw).hexdigest() in shown
    assert (tmp_path / "hello.txt").read_bytes() == b"hello stage0"


def test_照合に同意しなければ展開しない(monkeypatch, tmp_path):
    raw = _make_zip("hello.txt", b"hello stage0")
    texts = _to_texts(raw, 3)

    printed, shown = _run(monkeypatch, tmp_path, texts, "n")

    assert hashlib.sha256(raw).hexdigest() in printed
    assert list(tmp_path.iterdir()) == []


def test_形式に合わない_QR_は捨てて続ける(monkeypatch, tmp_path):
    raw = _make_zip("hello.txt", b"hello stage0")
    texts = _to_texts(raw, 3)
    foreign = ["https://example.com/", "a|b|c", "1|x|abc"]

    printed, shown = _run(monkeypatch, tmp_path, [texts[0], *foreign, texts[1], texts[2]], "y")

    assert hashlib.sha256(raw).hexdigest() in shown
    assert (tmp_path / "hello.txt").read_bytes() == b"hello stage0"


def test_total_が変わったら集めかけを捨てて集め直す(monkeypatch, tmp_path):
    old = _to_texts(_make_zip("old.txt", b"old" * 50), 5)
    raw = _make_zip("new.txt", b"new stage0")
    texts = _to_texts(raw, 3)

    printed, shown = _run(monkeypatch, tmp_path, [old[3], old[4], *texts], "y")

    assert hashlib.sha256(raw).hexdigest() in shown
    assert [path.name for path in tmp_path.iterdir()] == ["new.txt"]


def test_読めない_QR_だけなら終わらない(monkeypatch, tmp_path):
    with pytest.raises(_Exhausted):
        _run(monkeypatch, tmp_path, ["https://example.com/"], "y")
