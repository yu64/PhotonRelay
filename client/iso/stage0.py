import base64,hashlib,io,zipfile,cv2
from pyzbar.pyzbar import ZBarSymbol,decode
c=cv2.VideoCapture(0)
d,n={},1
while len(d)<n:
    ok,f=c.read()
    if not ok:continue
    cv2.imshow("b",f);cv2.waitKey(1)
    for q in decode(f,[ZBarSymbol.QRCODE]):
        i,n,s=q.data.decode().split("|",2)
        n=int(n);d[int(i)]=s
r=base64.b64decode("".join(d[i] for i in range(n)))
print(hashlib.sha256(r).hexdigest())
zipfile.ZipFile(io.BytesIO(r)).extractall()
