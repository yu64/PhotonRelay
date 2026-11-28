"""LT符号のエンコード・デコードのテスト。"""

import math
import os
from photonrelay import fountain


def _decode_all(data):
    # 準備した data を LT 符号化し、全 symbol を順に入れて復元する
    encoder = fountain.Encoder(data)
    decoder = fountain.Decoder(encoder.k, encoder.total_len)
    seed = 0
    limit = encoder.k * 5 + 20
    while not decoder.is_done() and seed < limit:
        decoder.add_symbol(seed, encoder.symbol(seed))
        seed += 1
    return encoder, decoder, seed


def test_round_trip_no_loss():
    # 準備
    data = os.urandom(5000)
    # 実行
    encoder, decoder, seed = _decode_all(data)
    # 確認
    assert decoder.is_done()
    assert decoder.result() == data


def test_overhead_reasonable():
    # 準備: K=100 のデータ
    data = os.urandom(fountain.DEFAULT_BLOCK_SIZE * 100)
    # 実行
    encoder, decoder, seed = _decode_all(data)
    # 確認: K の 1.6 倍以内の symbol で復元できる
    assert decoder.is_done()
    assert seed <= encoder.k * 1.6


def test_single_block():
    # 準備: 1 block に収まる短いデータ
    data = b"short payload"
    # 実行
    encoder, decoder, seed = _decode_all(data)
    # 確認
    assert decoder.is_done()
    assert decoder.result() == data


def test_single_block_symbols_identical():
    # 準備: K=1 なら次数は常に1・対象は block 0 だけ
    encoder = fountain.Encoder(b"short", 256)
    # 確認: どの seed でも同じ symbol（単一ブロック）になる
    assert encoder.k == 1
    s0 = encoder.symbol(0)
    assert encoder.symbol(5) == s0
    assert encoder.symbol(99) == s0


def _naive_cdf(k, c, delta):
    # TS の createCdf を写した参照。重みの合計は i=0 から順に足す素朴な加算にする
    if k == 1:
        return [0, 1 << 32]
    rho = [0.0] * (k + 1)
    rho[1] = 1.0 / k
    for i in range(2, k + 1):
        rho[i] = 1.0 / (i * (i - 1))
    tau = [0.0] * (k + 1)
    r = c * math.log(k / delta) * math.sqrt(k)
    pivot = min(k, math.floor(k / r)) if r > 0 else 0
    for i in range(1, pivot):
        tau[i] = r / (i * k)
    if 1 <= pivot <= k:
        tau[pivot] = r * math.log(r / delta) / k
    total = 0.0
    for i in range(k + 1):
        total += rho[i] + tau[i]
    cdf = [0] * (k + 1)
    acc = 0.0
    for i in range(1, k + 1):
        acc += (rho[i] + tau[i]) / total
        cdf[i] = math.floor(acc * (1 << 32))
    cdf[k] = 1 << 32
    return cdf


def test_cdf_matches_naive_sum():
    # 準備: Python 3.12 以降の sum() は補償付き加算で、577・1037 などで丸めが変わる
    ks = [1, 2, 15, 63, 577, 674, 1037, 1061, 1106]
    # 実行・確認: Python の版に依らず、TS と同じ素朴な加算の CDF になる
    for k in ks:
        got = fountain._build_cdf(k, fountain.DEFAULT_C, fountain.DEFAULT_DELTA)
        assert got == _naive_cdf(k, fountain.DEFAULT_C, fountain.DEFAULT_DELTA), k


def test_estimate_need_matches_decode():
    # 準備: K=1・ちょうど1枚・2枚・中・大の大きさ
    sizes = [1, 256, 257, 3000, 20000]
    for size in sizes:
        # 実行: 中身を使って seed 0 から順に復号した枚数を数える
        encoder, decoder, seed = _decode_all(os.urandom(size))
        # 確認: 目安はその枚数と同じ（Web の countToComplete と同じ数え方）
        assert decoder.is_done()
        assert fountain.estimate_need(encoder.k) == seed, size
