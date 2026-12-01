import base64, hashlib, io, zipfile
import cv2
import zxingcpp

camera = cv2.VideoCapture(0)
chunks = {}
total = 1
while len(chunks) < total:
    ok, frame = camera.read()
    if not ok:
        continue
    cv2.imshow("boot", frame)
    cv2.waitKey(1)
    for qr in zxingcpp.read_barcodes(frame, zxingcpp.BarcodeFormat.QRCode):
        index, total, data = qr.text.split("|", 2)
        total = int(total)
        chunks[int(index)] = data

raw = base64.b64decode("".join(chunks[i] for i in range(total)))
print(hashlib.sha256(raw).hexdigest())
zipfile.ZipFile(io.BytesIO(raw)).extractall()
