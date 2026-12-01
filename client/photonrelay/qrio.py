"""QRの描画と復号(zxing-cpp)（設計書 §5, §9, §12）。

QR の画像は numpy のグレースケール（白 255・黒 0）で扱う。
封書は base45 にして英数字モードで格納する（理由は base45.py）。
base64 より 1 枚に入る量が 3 割ほど多い。
Python 版が QR で運ぶのは FRAME の封書だけなので、base45 はここで掛ける。Web 側では
FRAME の封筒が封書を base45 の文字にし、QR はその文字をそのまま入れる（URL の封筒の
URL は文字のまま入る）。QR の上では、どちらも同じ英数字モードの base45 になる。
密度（QRバージョン）はキャリブレーションで選べるよう、低→高のラダーを用意する。
"""

import enum
import math

import numpy as np
import zxingcpp

from . import base45


class Ecc(enum.Enum):
    """誤り訂正レベル。"""

    L = "L"
    M = "M"
    Q = "Q"
    H = "H"


# 密度ラダー（低密度→高密度）。キャリブレーションで安定して通る最高密度を選ぶ
DENSITY_LADDER = [10, 13, 16, 20, 25]


def encode(data, version=None, ecc=Ecc.M, box_size=8, border=4):
    # 生バイトを base45 にし、QR 画像を作る（base45 の文字だけなので英数字モードになる）
    # zxing-cpp は ECC の既定が L で、知らない引数を黙って無視するので、ec_level は必ず渡す
    options = {"ec_level": ecc.value}
    if version is not None:
        options["version"] = version
    barcode = zxingcpp.create_barcode(base45.encode(data), zxingcpp.BarcodeFormat.QRCode, **options)
    image = np.array(zxingcpp.write_barcode_to_image(barcode, scale=box_size, add_quiet_zones=False))
    return np.pad(image, border * box_size, constant_values=255)


def encode_grid(datas, ecc=Ecc.M, box_size=8, border=4, gap_modules=2):
    # 複数の QR を格子に並べた1枚の画像を作る（Web の drawQrGrid と同じ並べ方）
    # セルは最大の QR に合わせ、隣と取り違えないようセル間に余白を足す
    images = [encode(d, ecc=ecc, box_size=box_size, border=border) for d in datas]
    cols = math.ceil(math.sqrt(len(images)))
    rows = math.ceil(len(images) / cols)
    cell = max(img.shape[0] for img in images)
    gap = gap_modules * box_size
    sheet = np.full((cell * rows + gap * (rows - 1), cell * cols + gap * (cols - 1)), 255, dtype=np.uint8)
    for idx, img in enumerate(images):
        size = img.shape[0]
        pad = (cell - size) // 2  # セル内で中央寄せ
        x = (idx % cols) * (cell + gap) + pad
        y = (idx // cols) * (cell + gap) + pad
        sheet[y:y + size, x:x + size] = img
    return sheet


def decode(image):
    # 画像から最初の QR を復号して生バイトへ戻す（無ければ None）
    found = decode_all(image)
    return found[0] if found else None


def decode_all(image):
    # 画像に写っている QR を全部復号して生バイトの一覧にする（読めない物は飛ばす）
    out = []
    for symbol in zxingcpp.read_barcodes(image, zxingcpp.BarcodeFormat.QRCode):
        try:
            out.append(base45.decode(symbol.text))
        except ValueError:
            continue
    return out
