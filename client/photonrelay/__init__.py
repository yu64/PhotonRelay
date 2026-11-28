"""PhotonRelay 共有コーデック。

stage-1（relay.py）と client.py が同じ実装を共有するため、LT符号・フレーミング・
セッションは Python に一本化する（設計書 §7）。
"""

from . import frame, fountain, session

__all__ = ["frame", "fountain", "session"]
