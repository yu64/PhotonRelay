# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "opencv-python",
#   "zxing-cpp",
#   "qrcode[pil]",
#   "numpy",
# ]
# ///
"""光学クライアント（uv で環境を汚さず実行）。実体は photonrelay.optical。

stage-0 で入れた端末では relay.py を使う（中身は同じ）。
普通のPCでは uv が一時環境に依存を入れて実行するので、グローバルの Python を汚さない。

  uv run client.py receive
  uv run client.py send --in file.bin --grid 4 --full
"""

from photonrelay import optical


if __name__ == "__main__":
    optical.main()
