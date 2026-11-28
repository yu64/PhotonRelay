"""Windows の cp932 コンソールで、表示文字列が落ちないこと。"""

import os

from photonrelay import envelope, fountain, frame, receiver


def test_status_text_is_cp932_encodable():
    # 準備: 受信途中と目安超えの両方の表示を作る
    t = [0.0]
    recv = receiver.Receiver(clock=lambda: t[0])
    encoder = fountain.Encoder(envelope.wrap("a", os.urandom(20000)), 128)
    texts = [recv.status_text()]
    for seed in range(encoder.k * 3):
        recv.feed(
            frame.encode(
                frame.Packet(
                    frame.FILE_DATA_TYPE,
                    1,
                    seed,
                    encoder.k,
                    encoder.total_len,
                    encoder.symbol(seed),
                )
            )
        )
        t[0] += 0.1
        texts.append(recv.status_text())
        if recv.is_done():
            break

    # 実行・確認: どの表示も cp932 で符号化できる
    for text in texts:
        text.encode("cp932")
