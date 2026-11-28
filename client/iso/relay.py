# /// script
# requires-python = ">=3.11"
# dependencies = ["opencv-python", "pyzbar", "qrcode[pil]", "numpy"]
# ///
"""隔離PC側 stage-1 の入口（設計書 §8）。実体は photonrelay.optical。

必要なライブラリは先頭の宣言（PEP 723）に書いてある。Python 版で使うライブラリの正はこの宣言。

  uv run relay.py receive                 # 送信側のファイル名で保存
  uv run relay.py receive --out x.bin     # 保存名を指定
  uv run relay.py send --in <file>        # 既定: QR 1枚・10fps。送信中に 1/2/3・+/-・f/s で変更
  uv run relay.py send --in <file> --grid 4 --full
"""

from photonrelay import optical


if __name__ == "__main__":
    optical.main()
