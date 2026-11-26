"""base45（RFC 9285）⇄ bytes（Web 側の photon-core/util/Base45.ts と同じ）。

QR の英数字モードで使える 45 文字だけで書く。2 バイトを 3 文字にし、英数字モードは
1 文字 5.5 ビットで入るので、バイトモードにそのまま入れるより 3% ほどしか増えない。
バイトモードにしないのは、pyzbar がバイトモードの中身を文字として読み直し、
任意のバイト列が化けるため。
"""

ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"

_BASE = 45
_INDEX = {c: i for i, c in enumerate(ALPHABET)}


def encode(data):
    # bytes を base45 の文字列にする
    out = []
    for i in range(0, len(data) - 1, 2):
        n = data[i] * 256 + data[i + 1]
        out += [ALPHABET[n % _BASE], ALPHABET[n // _BASE % _BASE], ALPHABET[n // (_BASE * _BASE)]]
    # 奇数バイトなら、最後の 1 バイトは 2 文字にする
    if len(data) % 2:
        n = data[-1]
        out += [ALPHABET[n % _BASE], ALPHABET[n // _BASE]]
    return "".join(out)


def decode(text):
    # base45 を bytes に戻す。使えない文字や、長さ・値が合わないときは ValueError
    if len(text) % 3 == 1:
        raise ValueError("base45 の長さが合わない")
    out = bytearray()
    for i in range(0, len(text), 3):
        chunk = text[i:i + 3]
        n = 0
        for c in reversed(chunk):
            if c not in _INDEX:
                raise ValueError(f"base45 に無い文字: {c!r}")
            n = n * _BASE + _INDEX[c]
        size = 2 if len(chunk) == 3 else 1
        if n >= 256 ** size:
            raise ValueError("base45 の値が大きすぎる")
        out += n.to_bytes(size, "big")
    return bytes(out)
