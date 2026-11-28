"""光学転送の封筒（Web の envelope.ts と同一仕様）。

[name_len(2B, ビッグエンディアン)][name(UTF-8)][data]
拡張子込みのファイル名をデータと一緒に運び、受信側が元の名前で保存できるようにする。
名前なし（テキスト送信など）は name_len=0。
"""

import os
import struct

MAX_NAME_BYTES = 0xFFFF
# 保存名の長さの上限（UTF-8 のバイト）。Linux は 255 バイト、Windows は 255 文字が上限。
# UTF-8 のバイト数は UTF-16 の文字数より少なくならないので、バイトで切れば両方に収まる。
# to_unique_path の「 (n)」と、Windows のパス全体の長さ（MAX_PATH の 260 文字）のために
# 余裕を残す。フォルダが 130 文字くらい深くても開ける長さにする（日本語なら 40 文字）
MAX_FILE_NAME_BYTES = 120
# これより長い拡張子は拡張子とみなさず、名前の一部として切る
MAX_EXT_BYTES = 32
# Windows が装置として扱う名前（大文字小文字を区別しない）。拡張子が付いていても装置になる
WINDOWS_RESERVED_NAMES = frozenset(
    ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"]
    + [f"{port}{n}" for port in ("COM", "LPT") for n in "0123456789¹²³"]
)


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
    base = _to_short_file_name(base)
    # 切ったあとに装置の名前になることもあるので、切ってから見る。
    # どの OS で受けても同じ保存名になるよう、Windows 以外でも避ける。
    # 頭に _ を付けて伸びた分は切り直す（頭の _ は残るので、もう装置の名前にはならない）
    if _is_windows_reserved_name(base):
        base = _to_short_file_name("_" + base)
    return base


def _is_windows_reserved_name(base):
    # 拡張子の前の部分（最初の . より前、末尾の空白を落としたもの）が装置の名前かを返す
    stem = base.split(".", 1)[0].rstrip(" ")
    return stem.upper() in WINDOWS_RESERVED_NAMES


def _to_short_file_name(base):
    # 長すぎる名前を、拡張子を残して MAX_FILE_NAME_BYTES に収まるように切る
    if len(base.encode("utf-8")) <= MAX_FILE_NAME_BYTES:
        return base
    stem, ext = os.path.splitext(base)
    if len(ext.encode("utf-8")) > MAX_EXT_BYTES:
        stem, ext = base, ""
    room = MAX_FILE_NAME_BYTES - len(ext.encode("utf-8"))
    # 文字の途中で切らないよう、バイトで切ってから壊れた末尾を捨てる
    stem = stem.encode("utf-8")[:room].decode("utf-8", errors="ignore")
    return stem.rstrip(" .") + ext


def to_unique_path(path):
    # 既にあれば「名前 (1).拡張子」のように番号を付けて、上書きしない
    if not os.path.exists(path):
        return path
    stem, ext = os.path.splitext(path)
    n = 1
    while os.path.exists(f"{stem} ({n}){ext}"):
        n += 1
    return f"{stem} ({n}){ext}"
