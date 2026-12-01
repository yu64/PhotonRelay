"""手で打つ stage-0（boot/stage0.py）が、QR の断片から zip を戻すこと（カメラ無し）。

cv2.VideoCapture を、決めた順に QR の絵を返す偽物に差し替えて、本物のスクリプトを runpy で動かす。
窓は出さない。
"""

import base64
import builtins
import hashlib
import io
import os
import runpy
import sys
import zipfile

import cv2
import numpy as np
import pytest
import zxingcpp

STAGE0 = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "boot", "stage0.py")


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
    barcode = zxingcpp.create_barcode(text, zxingcpp.BarcodeFormat.QRCode)
    image = np.array(zxingcpp.write_barcode_to_image(barcode, scale=4))
    return cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)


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


def _run(monkeypatch, tmp_path, texts):
    # stage-0 を偽のカメラで動かし、print した文字を返す
    frames = [_to_image(text) for text in texts]
    printed = []
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(cv2, "VideoCapture", lambda *args: _FakeCamera(frames))
    monkeypatch.setattr(cv2, "imshow", lambda *args: None)
    monkeypatch.setattr(cv2, "waitKey", lambda *args: -1)
    monkeypatch.setattr(builtins, "print", lambda *args, **kwargs: printed.append(" ".join(map(str, args))))
    runpy.run_path(STAGE0, run_name="__main__")
    return printed


def test_断片から_zip_を戻し_SHA_256_を出して展開する(monkeypatch, tmp_path):
    raw = _make_zip("hello.txt", b"hello stage0")
    texts = _to_texts(raw, 3)

    printed = _run(monkeypatch, tmp_path, texts)

    assert printed == [hashlib.sha256(raw).hexdigest()]
    assert (tmp_path / "hello.txt").read_bytes() == b"hello stage0"


def test_断片の順番がばらばらで重なっていても戻せる(monkeypatch, tmp_path):
    raw = _make_zip("hello.txt", b"hello stage0" * 20)
    texts = _to_texts(raw, 4)

    printed = _run(monkeypatch, tmp_path, [texts[2], texts[0], texts[2], texts[3], texts[0], texts[1]])

    assert printed == [hashlib.sha256(raw).hexdigest()]
    assert (tmp_path / "hello.txt").read_bytes() == b"hello stage0" * 20


def test_pyzbar_が無くても読める(monkeypatch, tmp_path):
    raw = _make_zip("hello.txt", b"hello stage0")
    texts = _to_texts(raw, 2)
    monkeypatch.setitem(sys.modules, "pyzbar", None)
    monkeypatch.setitem(sys.modules, "pyzbar.pyzbar", None)

    printed = _run(monkeypatch, tmp_path, texts)

    assert printed == [hashlib.sha256(raw).hexdigest()]


def test_断片が揃うまでは終わらない(monkeypatch, tmp_path):
    texts = _to_texts(_make_zip("hello.txt", b"hello stage0"), 3)

    with pytest.raises(_Exhausted):
        _run(monkeypatch, tmp_path, texts[:2])
