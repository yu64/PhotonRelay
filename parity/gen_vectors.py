"""JS/Python 共通の parity・ゴールデン検証ベクタを、このフォルダの vectors.json に書き出す。

複数の K（K=1・小・大）と多様な frame を固定の期待バイトとして出す。TS も Python も
この固定ファイルに対して厳密一致を確かめるので、コーデックの変異（ミューテーション）を
高確率で殺せる。送信の既定の block を optical から読むので、opencv 等も要る。
"""

import json
import os
import random

from photonrelay import base45, envelope, frame, fountain, optical, receiver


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


_MASK64 = (1 << 64) - 1
_GOLDEN = 0x9E3779B97F4A7C15
_MIX1 = 0xBF58476D1CE4E5B9
_MIX2 = 0x94D049BB133111EB

# 合計の丸めが Python 3.12 以降の sum()（補償付き加算）と素朴な加算とで違い、
# CDF の1要素が 1 ずれる K と、その要素の番号（K<3000 で確かめた中の2つ）
_CDF_EDGES = [(577, 213), (1037, 725)]
# 要る枚数の目安を照らす K。K=1・小・中・大と、Python の送信の上限の K（1 MiB を 256 B で割った数と封筒の分）
_COMPLETE_COUNT_KS = [1, 2, 10, 63, 142, 1000, 4097]
# そのときの block の大きさ。別の block の XOR がたまたま同じバイトにならない長さにする
_EDGE_BLOCK = 8


def _unshift(z, shift):
    # z ^ (z >> shift) を戻す
    x = z
    for _ in range(64 // shift + 1):
        x = z ^ (x >> shift)
    return x & _MASK64


def _unmix(out):
    # splitmix64 の混ぜを戻し、その出力になる state を返す
    z = _unshift(out, 31)
    z = (z * pow(_MIX2, -1, 1 << 64)) & _MASK64
    z = _unshift(z, 27)
    z = (z * pow(_MIX1, -1, 1 << 64)) & _MASK64
    return _unshift(z, 30)


def _seed_for_u32(u32):
    # 最初の next_u64 の上位 32bit が u32 になる seed を探す。
    # JS の number で正確に持てるよう 2^53 未満のものにする
    for low in range(1 << 32):
        seed = (_unmix((u32 << 32) | low) - _GOLDEN) & _MASK64
        if seed < (1 << 53):
            return seed
    raise ValueError(u32)


def _cdf_edge(k, index):
    # CDF の境界の両側（すぐ下とちょうど境界）の u32 を引く seed の symbol。
    # 合計の丸めが違うと、どちらかの seed だけ次数が変わり別の block の XOR になる
    cdf = fountain._build_cdf(k, fountain.DEFAULT_C, fountain.DEFAULT_DELTA)
    rng = random.Random(k)
    data = bytes(rng.getrandbits(8) for _ in range(k * _EDGE_BLOCK))
    encoder = fountain.Encoder(data, _EDGE_BLOCK)
    vectors = []
    for u32 in [cdf[index] - 1, cdf[index]]:
        seed = _seed_for_u32(u32)
        vectors.append({"seed": seed, "symbolHex": encoder.symbol(seed).hex()})
    return {
        "blockSize": _EDGE_BLOCK,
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
        # Python の受信が受け取る本体の大きさと k の上限。TS で photon-core の値（Web の受信）と照らす
        "maxBodyLength": receiver.MAX_BODY_LENGTH,
        "maxBlockCount": receiver.MAX_BLOCK_COUNT,
        # CDF の境界に当たる seed の symbol。合計の丸めの違いを TS と照らす
        "cdfEdges": [_cdf_edge(k, index) for k, index in _CDF_EDGES],
        # 要る枚数の目安（Python の送信と受信が出す「目安 n枚」）。TS で countToComplete と照らす
        "completeCounts": [
            {"k": k, "count": fountain.estimate_need(k)} for k in _COMPLETE_COUNT_KS
        ],
    }
    path = os.path.join(os.path.dirname(__file__), "vectors.json")
    with open(path, "w") as f:
        f.write(json.dumps(out))
    total = sum(len(c["fountain"]) for c in cases)
    print(f"wrote {os.path.abspath(path)} / cases={len(cases)} / symbols={total} / frames={len(frames)}")


if __name__ == "__main__":
    main()
