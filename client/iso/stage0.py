# PhotonRelay stage-0: hand-typed bootstrap kernel.
# Camera -> collect simple-loop QR (index|total|payload) -> base64 decode ->
# unzip stage-1 (photonrelay + relay.py) -> print sha256. Verify sha, then run relay.py.

import base64, hashlib, io, zipfile
import cv2
from pyzbar.pyzbar import decode

cap = cv2.VideoCapture(0)
chunks = {}
total = None
while True:
    ok, frame = cap.read()
    if not ok:
        continue
    cv2.imshow("stage0", frame)
    cv2.waitKey(1)
    for qr in decode(frame):
        i, n, payload = qr.data.decode().split("|", 2)
        total = int(n)
        chunks[int(i)] = payload
    if total is not None and len(chunks) == total:
        break

raw = base64.b64decode("".join(chunks[k] for k in range(total)))
zipfile.ZipFile(io.BytesIO(raw)).extractall(".")
print("sha256:", hashlib.sha256(raw).hexdigest())
print("verify sha, then: python relay.py receive --out result.bin")
