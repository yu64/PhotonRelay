"""セッション情報・方向・ハッシュ（設計書 §5, §8）。"""

import enum
import hashlib
import secrets
from dataclasses import dataclass


class Direction(enum.Enum):
    """転送方向。"""

    DOWN = "down"  # 自由PC → 隔離PC
    UP = "up"      # 隔離PC → 自由PC


@dataclass(frozen=True)
class Session:
    """1転送＝1セッション分の情報。"""

    session_id: int
    direction: Direction
    total_len: int
    sha256: str
    k: int
    block_size: int


def create_session_id():
    # 16bit のセッション識別子を無作為に作る
    return secrets.randbelow(1 << 16)


def to_sha256(data):
    # バイト列の SHA256 を16進文字列で返す
    return hashlib.sha256(data).hexdigest()
