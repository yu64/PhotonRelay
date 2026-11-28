"""セッション識別子とハッシュ（設計書 §5, §8）。"""

import hashlib
import secrets


def create_session_id():
    # 16bit のセッション識別子を無作為に作る
    return secrets.randbelow(1 << 16)


def to_sha256(data):
    # バイト列の SHA256 を16進文字列で返す
    return hashlib.sha256(data).hexdigest()
