"""LT符号のエンコード・デコードのテスト。"""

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
