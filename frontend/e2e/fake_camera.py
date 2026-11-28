# E2E 用の偽のカメラ（e2e/boot.spec.ts から使う）。
# cv2.VideoCapture を「フォルダの PNG を名前の順に繰り返し返すもの」に差し替えて、スクリプトに手を入れずに動かす。
# カメラらしく、少し小さくしてぼかし、暗くする。窓は出さない。
# スクリプトを動かす前に、撮った絵と崩した絵のそれぞれで断片の番号がそろうかを見て、
# 足りなければ「撮り損ねた」のか「崩すと読めない」のかを言って止める。
# 使い方: python fake_camera.py <絵のフォルダ> <動かすスクリプト> [引数...]
import glob
import os
import runpy
import sys

import cv2
from pyzbar.pyzbar import ZBarSymbol, decode

# 絵を何周しても終わらなければ止める（いつまでも回り続けないように）。
MAX_LAPS = 20


def to_camera_like(image):
    h, w = image.shape[:2]
    small = cv2.resize(image, (int(w * 0.6), int(h * 0.6)), interpolation=cv2.INTER_AREA)
    framed = cv2.copyMakeBorder(small, 60, 60, 120, 120, cv2.BORDER_CONSTANT, value=(60, 60, 60))
    return cv2.convertScaleAbs(cv2.GaussianBlur(framed, (3, 3), 0), alpha=0.85, beta=10)


def read_fragments(images):
    # 絵から読める断片（stage-0 と同じ「番号|総数|中身」）を集め、出てきた総数と番号を返す。
    totals = set()
    found = set()
    for image in images:
        for qr in decode(image, [ZBarSymbol.QRCODE]):
            try:
                i, m, _ = qr.data.decode().split("|", 2)
                totals.add(int(m))
                found.add(int(i))
            except ValueError:
                pass
    return totals, found


def check_frames(raws, frames):
    # 撮った絵で番号がそろわなければ撮り損ね、崩した絵でだけそろわなければ読めない断片がある。
    totals, found = read_fragments(raws)
    if len(totals) != 1:
        raise SystemExit(f"撮った絵の総数が1つに決まらない: {sorted(totals)}")
    total = totals.pop()
    missing = sorted(set(range(total)) - found)
    if missing:
        raise SystemExit(f"撮り損ねた断片がある（撮った絵に無い）: {total} 個のうち番号 {missing}")
    _, found = read_fragments(frames)
    missing = sorted(set(range(total)) - found)
    if missing:
        raise SystemExit(f"カメラらしく崩した絵で読めない断片がある: {total} 個のうち番号 {missing}")


class FakeCamera:
    def __init__(self, *args, **kwargs):
        self.count = 0

    def read(self):
        if self.count >= len(FRAMES) * MAX_LAPS:
            raise SystemExit(f"断片は全部読める絵なのに、{MAX_LAPS} 周しても終わらなかった")
        image = FRAMES[self.count % len(FRAMES)]
        self.count += 1
        return True, image.copy()

    def set(self, *args):
        return True

    def isOpened(self):
        return True

    def release(self):
        pass


paths = sorted(glob.glob(os.path.join(sys.argv[1], "*.png")))
RAWS = [cv2.imread(path) for path in paths]
if not RAWS:
    raise SystemExit(f"{sys.argv[1]} に PNG が無い")
FRAMES = [to_camera_like(image) for image in RAWS]
check_frames(RAWS, FRAMES)
cv2.VideoCapture = FakeCamera
cv2.imshow = lambda *args, **kwargs: None
cv2.namedWindow = lambda *args, **kwargs: None
cv2.destroyAllWindows = lambda *args, **kwargs: None
script = sys.argv[2]
sys.argv = sys.argv[2:]
# python script.py で動かしたときと同じく、スクリプトのフォルダから import できるようにする。
sys.path.insert(0, os.path.dirname(os.path.abspath(script)))
runpy.run_path(script, run_name="__main__")
