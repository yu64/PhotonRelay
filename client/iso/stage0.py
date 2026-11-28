import base64, hashlib, io, zipfile
import cv2
from pyzbar.pyzbar import ZBarSymbol, decode

camera = cv2.VideoCapture(0)
chunks = {}
total = 1
while len(chunks) < total:
    ok, frame = camera.read()
    if not ok:
        continue
    cv2.imshow("boot", frame)
    cv2.waitKey(1)
    for qr in decode(frame, [ZBarSymbol.QRCODE]):
        index, total, data = qr.data.decode().split("|", 2)
        total = int(total)
        chunks[int(index)] = data

raw = base64.b64decode("".join(chunks[i] for i in range(total)))
print(hashlib.sha256(raw).hexdigest())
zipfile.ZipFile(io.BytesIO(raw)).extractall()
