"""QRの描画・復号の往復テスト（カメラ無し、生成画像で検証）。"""

import importlib
import os
import sys

import qrcode

from photonrelay import qrio


def test_round_trip_sizes():
    # 準備・実行・確認: いくつかのサイズで生バイトが往復する
    for size in [50, 200, 500, 800]:
        data = os.urandom(size)
        assert qrio.decode(qrio.encode(data)) == data


def test_ecc_levels():
    # 準備
    data = os.urandom(200)
    # 実行・確認: 全 ECC レベルで往復する
    for ecc in qrio.Ecc:
        assert qrio.decode(qrio.encode(data, ecc=ecc)) == data


def test_version_grows_with_size():
    # 準備
    small = qrio.encode(os.urandom(50))
    large = qrio.encode(os.urandom(800))
    # 確認: box_size 固定なので、版が上がると画像も大きい
    assert large.size[0] > small.size[0]


def test_skips_non_base45_qr():
    # 準備: base45 に無い小文字の QR（他の用途のもの）
    qr = qrcode.QRCode()
    qr.add_data("hello")
    qr.make(fit=True)
    image = qr.make_image().convert("L")
    # 実行・確認: 読まなかったことにする
    assert qrio.decode(image) is None


def test_reads_without_pyzbar(monkeypatch):
    # 準備: pyzbar が入っていない端末にする（読むのは zxing-cpp。OS に zbar を入れなくてよい）
    monkeypatch.setitem(sys.modules, "pyzbar", None)
    monkeypatch.setitem(sys.modules, "pyzbar.pyzbar", None)
    monkeypatch.delitem(sys.modules, "photonrelay.qrio")
    fresh = importlib.import_module("photonrelay.qrio")
    data = os.urandom(200)
    # 実行・確認
    assert fresh.decode(fresh.encode(data)) == data


def test_zero_block_round_trip():
    # 準備: 0 が長く続く封書（LT の最後のブロックの 0 埋めと同じ）。
    # qrcode の不具合で、誤り訂正のブロックが全部 0 だと QR を作れなかった
    for n in range(100, 200):
        data = bytes(range(1, 21)) + bytes(n)
        # 実行・確認
        assert qrio.decode(qrio.encode(data)) == data
