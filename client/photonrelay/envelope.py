"""光学転送の封筒（Web の envelope.ts と同一仕様）。

[name_len(2B, ビッグエンディアン)][name(UTF-8)][data]
拡張子込みのファイル名をデータと一緒に運び、受信側が元の名前で保存できるようにする。
名前なし（テキスト送信など）は name_len=0。
"""

import os
import struct

MAX_NAME_BYTES = 0xFFFF


def wrap(name, data):
    # ファイル名とデータを封筒に詰める
    name_bytes = name.encode("utf-8")
    if len(name_bytes) > MAX_NAME_BYTES:
        raise ValueError("ファイル名が長すぎる")
    return struct.pack(">H", len(name_bytes)) + name_bytes + bytes(data)


def unwrap(blob):
    # 封筒から (ファイル名, データ) を取り出す。壊れていても可能な範囲で返す
    if len(blob) < 2:
        return "", bytes(blob)
    (name_len,) = struct.unpack(">H", blob[:2])
    end = min(2 + name_len, len(blob))
    name = blob[2:end].decode("utf-8", errors="replace")
    return name, bytes(blob[end:])


def to_safe_file_name(name, fallback="result.bin"):
    # 送信側が付けた名前を、カレントに置いても安全なファイル名にする
    # （パス区切り・制御文字・親ディレクトリ参照を除く）
    base = os.path.basename(name.replace("\\", "/"))
    base = "".join(ch for ch in base if ch.isprintable() and ch not in '<>:"/\\|?*')
    base = base.strip(" .")
    if not base:
        return fallback
    return base


def to_unique_path(path):
    # 既にあれば「名前 (1).拡張子」のように番号を付けて、上書きしない
    if not os.path.exists(path):
        return path
    stem, ext = os.path.splitext(path)
    n = 1
    while os.path.exists(f"{stem} ({n}){ext}"):
        n += 1
    return f"{stem} ({n}){ext}"
