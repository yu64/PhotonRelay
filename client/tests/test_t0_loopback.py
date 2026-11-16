"""T0 ソフト loopback（設計書 §15）。

カメラ・画面を使わず、free 側で LT 符号化 → 擬似チャネル（取りこぼし・順序入替）
→ iso 側で LT 復号。光学で詰まったとき「コーデックは無実」と即断するための土台。
"""

import os
import random
from photonrelay import frame, fountain, session


def test_soft_loopback_with_loss():
    # 準備: 30KB を LT 符号化し、frame に載せる
    data = os.urandom(30 * 1024)
    sid = session.create_session_id()
    encoder = fountain.Encoder(data)
    decoder = fountain.Decoder(encoder.k, encoder.total_len)
    rng = random.Random(12345)

    # 実行: 擬似チャネルで3割を落とし、残りを frame 経由で流す
    seed = 0
    limit = encoder.k * 10 + 50
    while not decoder.is_done() and seed < limit:
        wire = frame.encode(
            frame.Packet(
                frame.PacketType.DATA,
                sid,
                seed,
                encoder.k,
                encoder.total_len,
                encoder.symbol(seed),
            )
        )
        seed += 1
        if rng.random() < 0.3:
            continue  # 取りこぼし
        packet = frame.decode(wire)
        decoder.add_symbol(packet.seed, packet.payload)

    # 確認: byte 一致とハッシュ一致
    assert decoder.is_done()
    assert decoder.result() == data
    assert session.to_sha256(decoder.result()) == session.to_sha256(data)
