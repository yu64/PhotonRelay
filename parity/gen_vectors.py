"""JS/Python 共通の parity・ゴールデン検証ベクタを、このフォルダの vectors.json に書き出す。

複数の K（K=1・小・大）と多様な frame を固定の期待バイトとして出す。TS も Python も
この固定ファイルに対して厳密一致を確かめるので、コーデックの変異（ミューテーション）を
高確率で殺せる。送信の既定の block を optical から読むので、opencv 等も要る。
"""

import json
import os
import random

from photonrelay import base45, envelope, frame, fountain, optical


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

    # frame: 種類・各フィールドを変えて、エンディアン/フィールド取り違えを殺す
    # K は 2 バイトに収まらない値も入れる（K は 4 バイト）
    enc = fountain.Encoder(bytes(range(200)), 64)
    frames = []
    specs = [
        (frame.FILE_DATA_TYPE, 0x1234, 0xDEADBEEF, enc.k, enc.total_len),
        (frame.to_data_type("photon.text"), 0xABCD, 1, 7, 65535),
        (0x00000001, 0x0001, 0x01020304, 70000, 1),
        (0xFFFFFFFF, 0xFFFF, 0, 1, 70000),
    ]
    for i, (data_type, sid, seed, k, total_len) in enumerate(specs):
        payload = enc.symbol(i)
        packet = frame.Packet(data_type, sid, seed, k, total_len, payload)
        frames.append({
            "data_type": data_type,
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

    # 種類の名前から data_type を作る規則（UTF-8 の crc32）を固定する
    data_types = [
        {"name": name, "dataType": frame.to_data_type(name)}
        for name in ["photon.file", "photon.text", "種類"]
    ]

    # Python の送信（optical）が QR に入れる文字。既定の block で LT にし、frame にして
    # base45 にする（qrio.encode が英数字モードで入れる文字）。Web の受信の FRAME の
    # merger がこのまま読めるかを TS で確かめる。片方の block だけ変えると落ちる
    send_rng = random.Random(7)
    send_name = "送信.bin"
    send_data = bytes(send_rng.getrandbits(8) for _ in range(600))
    send_encoder = fountain.Encoder(envelope.wrap(send_name, send_data), optical.DEFAULT_SEND_BLOCK)
    send_texts = []
    for seed in range(send_encoder.k * 3 + 6):
        packet = frame.Packet(
            frame.FILE_DATA_TYPE,
            0x5A5A,
            seed,
            send_encoder.k,
            send_encoder.total_len,
            send_encoder.symbol(seed),
        )
        send_texts.append(base45.encode(frame.encode(packet)))
    optical_send = {"name": send_name, "dataHex": send_data.hex(), "texts": send_texts}

    out = {
        "cases": cases,
        "frames": frames,
        "envelopes": envelopes,
        "dataTypes": data_types,
        "opticalSend": optical_send,
        # Python の送信が送れる大きさの上限。TS で photon-core の値（Web の送信）と照らす
        "maxSendLength": optical.MAX_SEND_LENGTH,
    }
    path = os.path.join(os.path.dirname(__file__), "vectors.json")
    with open(path, "w") as f:
        f.write(json.dumps(out))
    total = sum(len(c["fountain"]) for c in cases)
    print(f"wrote {os.path.abspath(path)} / cases={len(cases)} / symbols={total} / frames={len(frames)}")


if __name__ == "__main__":
    main()
