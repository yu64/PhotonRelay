"""stage-1 バンドル（photonrelay + relay.py）を zip にまとめ、sha256 を表示する。

自由PCで実行する。生成した dist/s1.zip を PoC 送信ページで光学投下し、隔離PC の
stage-0 が受信して展開する。表示される sha256 を隔離PC側（stage-0 の表示）と目視照合する。
"""

import hashlib
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "dist", "s1.zip")


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as bundle:
        package = os.path.join(ROOT, "photonrelay")
        for name in sorted(os.listdir(package)):
            if name.endswith(".py"):
                bundle.write(os.path.join(package, name), f"photonrelay/{name}")
        bundle.write(os.path.join(ROOT, "iso", "relay.py"), "relay.py")
    data = open(OUT, "rb").read()
    print(f"dist/s1.zip: {len(data)} B")
    print(f"sha256: {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    main()
