"""JS/Python 共通の parity・ゴールデン検証ベクタを fixtures/vectors.json に書き出す。

複数の K（K=1・小・大）と多様な frame を固定の期待バイトとして出す。TS も Python も
この固定ファイルに対して厳密一致を確かめるので、コーデックの変異（ミューテーション）を
高確率で殺せる。純粋な frame/fountain のみ使うので opencv 等は不要。
"""

import json
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from photonrelay import envelope, frame, fountain


def _case(seed_src, size, block_size):
    # 1 ケース分の LT ベクタ（K の異なる3種をカバーする）
    rng = random.Random(seed_src)
    data = bytes(rng.getrandbits(8) for _ in range(size))
    encoder = fountain.Encoder(data, block_size)
    vectors = [
        {"seed": seed, "symbolHex": encoder.symbol(seed).hex()}
        for seed in range(encoder.k * 3 + 6)
    ]
    return {
        "blockSize": block_size,
        "dataHex": data.hex(),
        "k": encoder.k,
        "totalLen": encoder.total_len,
        "fountain": vectors,
    }


def main():
    cases = [
        _case(1, 100, 256),    # K=1（単一ブロック経路）
        _case(2, 1500, 100),   # K=15（中）
        _case(42, 4000, 64),   # K=63（大）
    ]

    # frame: 種別・各フィールドを変えて、エンディアン/フィールド取り違えを殺す
    enc = fountain.Encoder(bytes(range(200)), 64)
    frames = []
    specs = [
        (frame.PacketType.DATA, 0x1234, 0xDEADBEEF, enc.k, enc.total_len),
        (frame.PacketType.CTRL, 0xABCD, 1, 7, 65535),
        (frame.PacketType.DATA, 0x0001, 0x01020304, 300, 1),
        (frame.PacketType.DATA, 0xFFFF, 0, 1, 70000),
    ]
    for i, (ptype, sid, seed, k, total_len) in enumerate(specs):
        payload = enc.symbol(i)
        packet = frame.Packet(ptype, sid, seed, k, total_len, payload)
        frames.append({
            "type": int(ptype),
            "session_id": sid,
            "seed": seed,
            "k": k,
            "total_len": total_len,
            "payloadHex": payload.hex(),
            "wireHex": frame.encode(packet).hex(),
        })

    # 封筒: 名前なし・ASCII・日本語（UTF-8 多バイト）・空データで、長さと符号化を固定する
    envelopes = []
    for name, data in [
        ("", b"hello"),
        ("s1.zip", bytes(range(10))),
        ("写真.png", b"\x89PNG\r\n"),
        ("empty.txt", b""),
    ]:
        envelopes.append({
            "name": name,
            "dataHex": data.hex(),
            "wrappedHex": envelope.wrap(name, data).hex(),
        })

    out = {"cases": cases, "frames": frames, "envelopes": envelopes}
    path = os.path.join(os.path.dirname(__file__), "..", "..", "fixtures", "vectors.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(json.dumps(out))
    total = sum(len(c["fountain"]) for c in cases)
    print(f"wrote {os.path.abspath(path)} / cases={len(cases)} / symbols={total} / frames={len(frames)}")


if __name__ == "__main__":
    main()
