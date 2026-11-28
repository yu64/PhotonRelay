# E2E 用の偽のカメラ（e2e/boot.spec.ts から使う）。
# cv2.VideoCapture を「フォルダの PNG を名前の順に繰り返し返すもの」に差し替えて、スクリプトに手を入れずに動かす。
# カメラらしく、少し小さくしてぼかし、暗くする。窓は出さない。
# 使い方: python fake_camera.py <絵のフォルダ> <動かすスクリプト> [引数...]
import glob
import os
import runpy
import sys

import cv2

# 絵を何周しても終わらなければ、読めなかったとして止める（いつまでも回り続けないように）。
MAX_LAPS = 20


def to_camera_like(image):
    h, w = image.shape[:2]
    small = cv2.resize(image, (int(w * 0.6), int(h * 0.6)), interpolation=cv2.INTER_AREA)
    framed = cv2.copyMakeBorder(small, 60, 60, 120, 120, cv2.BORDER_CONSTANT, value=(60, 60, 60))
    return cv2.convertScaleAbs(cv2.GaussianBlur(framed, (3, 3), 0), alpha=0.85, beta=10)


class FakeCamera:
    def __init__(self, *args, **kwargs):
        self.count = 0

    def read(self):
        if self.count >= len(FRAMES) * MAX_LAPS:
            raise SystemExit(f"絵を {MAX_LAPS} 周しても終わらなかった")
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
FRAMES = [to_camera_like(cv2.imread(path)) for path in paths]
if not FRAMES:
    raise SystemExit(f"{sys.argv[1]} に PNG が無い")
cv2.VideoCapture = FakeCamera
cv2.imshow = lambda *args, **kwargs: None
cv2.namedWindow = lambda *args, **kwargs: None
cv2.destroyAllWindows = lambda *args, **kwargs: None
script = sys.argv[2]
sys.argv = sys.argv[2:]
# python script.py で動かしたときと同じく、スクリプトのフォルダから import できるようにする。
sys.path.insert(0, os.path.dirname(os.path.abspath(script)))
runpy.run_path(script, run_name="__main__")
