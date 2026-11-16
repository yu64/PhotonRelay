"""光学統合テスト（カメラ無し）。

LT → frame → QR画像 → 復号 → frame → LT を、実カメラの代わりに生成画像で通す。
物理層（カメラ・ピント・位置合わせ）を除いた全スタックの byte 一致を保証する。
"""

import os
import random
from photonrelay import frame, fountain, qrio, session


def test_optical_loopback_camera_less():
    # 準備: 4KB を LT 符号化する
    data = os.urandom(4 * 1024)
    sid = session.create_session_id()
    encoder = fountain.Encoder(data)
    decoder = fountain.Decoder(encoder.k, encoder.total_len)
    rng = random.Random(7)

    # 実行: frame を QR 画像にし、2割を落としつつ復号して LT に流す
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
        if rng.random() < 0.2:
            continue  # 取りこぼし相当
        raw = qrio.decode(qrio.encode(wire))
        if raw is None:
            continue  # 復号ミスも取りこぼし扱い
        packet = frame.decode(raw)
        decoder.add_symbol(packet.seed, packet.payload)

    # 確認: byte 一致とハッシュ一致
    assert decoder.is_done()
    assert decoder.result() == data
    assert session.to_sha256(decoder.result()) == session.to_sha256(data)
