import base64, hashlib, io, zipfile
import cv2
from pyzbar.pyzbar import ZBarSymbol, decode

cap = cv2.VideoCapture(0)
chunks = {}
n = 0
while not n or len(chunks) < n:
    ok, frame = cap.read()
    if not ok:
        continue
    cv2.imshow("boot", frame)
    cv2.waitKey(1)
    for qr in decode(frame, [ZBarSymbol.QRCODE]):
        try:
            i, m, data = qr.data.decode().split("|", 2)
            if int(m) != n: chunks, n = {}, int(m)
            chunks[int(i)] = data
        except ValueError: pass

raw = base64.b64decode("".join(chunks[i] for i in range(n)))
print(hashlib.sha256(raw).hexdigest())
if input("match? y/n ") == "y": zipfile.ZipFile(io.BytesIO(raw)).extractall()
