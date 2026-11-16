"""QRの描画(qrcode)と復号(pyzbar)（設計書 §5, §9, §12）。

生バイトのバイトモード格納はライブラリ都合で往復が安定しない（pyzbar の byte
復号が環境依存で化ける）ため、設計書 §9 のフォールバックどおり base64 で格納する。
密度（QRバージョン）はキャリブレーションで選べるよう、低→高のラダーを用意する。
"""

import base64
import enum
import math

import qrcode
from PIL import Image
from pyzbar.pyzbar import ZBarSymbol
from pyzbar.pyzbar import decode as _zbar_decode


class Ecc(enum.Enum):
    """誤り訂正レベル。"""

    L = qrcode.constants.ERROR_CORRECT_L
    M = qrcode.constants.ERROR_CORRECT_M
    Q = qrcode.constants.ERROR_CORRECT_Q
    H = qrcode.constants.ERROR_CORRECT_H


# 密度ラダー（低密度→高密度）。キャリブレーションで安定して通る最高密度を選ぶ
DENSITY_LADDER = [10, 13, 16, 20, 25]


def encode(data, version=None, ecc=Ecc.M, box_size=8, border=4):
    # 生バイトを base64 にして QR 画像（PIL, グレースケール）を作る
    payload = base64.b64encode(data).decode("ascii")
    qr = qrcode.QRCode(
        version=version,
        error_correction=ecc.value,
        box_size=box_size,
        border=border,
    )
    qr.add_data(payload)
    qr.make(fit=version is None)
    return qr.make_image(fill_color="black", back_color="white").convert("L")


def encode_grid(datas, ecc=Ecc.M, box_size=8, border=4, gap_modules=2):
    # 複数の QR を格子に並べた1枚の画像を作る（Web の drawQrGrid と同じ並べ方）
    # セルは最大の QR に合わせ、隣と取り違えないようセル間に余白を足す
    images = [encode(d, ecc=ecc, box_size=box_size, border=border) for d in datas]
    cols = math.ceil(math.sqrt(len(images)))
    rows = math.ceil(len(images) / cols)
    cell = max(img.size[0] for img in images)
    gap = gap_modules * box_size
    sheet = Image.new("L", (cell * cols + gap * (cols - 1), cell * rows + gap * (rows - 1)), 255)
    for idx, img in enumerate(images):
        pad = (cell - img.size[0]) // 2  # セル内で中央寄せ
        x = (idx % cols) * (cell + gap) + pad
        y = (idx // cols) * (cell + gap) + pad
        sheet.paste(img, (x, y))
    return sheet


def decode(image):
    # 画像から最初の QR を復号して生バイトへ戻す（無ければ None）
    found = decode_all(image)
    return found[0] if found else None


def decode_all(image):
    # 画像に写っている QR を全部復号して生バイトの一覧にする（読めない物は飛ばす）
    out = []
    for symbol in _zbar_decode(image, symbols=[ZBarSymbol.QRCODE]):
        try:
            out.append(base64.b64decode(symbol.data, validate=True))
        except Exception:
            continue
    return out
