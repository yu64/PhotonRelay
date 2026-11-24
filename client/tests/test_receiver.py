"""受信の中核（セッション切替・重複・複数QR）を、カメラ無しで確かめる。"""

import os

from photonrelay import envelope, fountain, frame, qrio, receiver


def _wires(data, name, session_id, block_size, seeds):
    # 送信側と同じく封筒→LT→frame にしたバイト列を作る
    encoder = fountain.Encoder(envelope.wrap(name, data), block_size)
    return [
        frame.encode(
            frame.Packet(
                frame.FILE_DATA_TYPE,
                session_id,
                seed,
                encoder.k,
                encoder.total_len,
                encoder.symbol(seed),
            )
        )
        for seed in seeds
    ]


def test_duplicates_do_not_count_and_name_is_restored():
    # 準備: 同じ symbol を2回ずつ流す
    data = os.urandom(3000)
    wires = _wires(data, "s1.zip", 7, 128, range(400))
    recv = receiver.Receiver()

    # 実行
    for wire in wires:
        recv.feed(wire)
        if recv.feed(wire):
            break

    # 確認: 重複は数えるが復号には使わず、名前とデータが戻る
    assert recv.is_done()
    assert recv.dup_reads >= recv.unique_count() - 1
    assert recv.result() == ("s1.zip", data)


def test_new_session_resets_decoder():
    # 準備: 古い転送を途中まで受けたあと、別セッションの転送が始まる
    old = _wires(os.urandom(5000), "old.bin", 1, 128, range(10))
    data = os.urandom(2000)
    new = _wires(data, "new.txt", 2, 128, range(400))
    recv = receiver.Receiver()

    # 実行
    for wire in old:
        recv.feed(wire)
    for wire in new:
        if recv.feed(wire):
            break

    # 確認: 古い symbol が混ざらず、新しい転送だけで復元できる
    assert recv.session_id == 2
    assert recv.result() == ("new.txt", data)


def test_corrupt_frames_are_counted_as_bad():
    # 準備
    wire = _wires(b"abc", "", 3, 128, [0])[0]
    broken = wire[:-1] + bytes([wire[-1] ^ 0xFF])
    recv = receiver.Receiver()

    # 実行
    done = recv.feed(broken)

    # 確認
    assert done is False
    assert recv.reads_bad == 1
    assert recv.decoder is None


def test_grid_image_is_fully_read():
    # 準備: 9枚を格子に並べた画像（Web の QR数=9 相当）
    wires = _wires(os.urandom(4000), "", 5, 128, range(9))
    sheet = qrio.encode_grid(wires, box_size=4)

    # 実行
    found = qrio.decode_all(sheet)

    # 確認: 1枚の画像から9枚とも読める
    assert sorted(found) == sorted(wires)


def test_grid_loopback_restores_data():
    # 準備: 4枚ずつ格子画像にして流す（カメラの代わり）
    data = os.urandom(3000)
    wires = _wires(data, "photo.jpg", 9, 128, range(400))
    recv = receiver.Receiver()

    # 実行
    for i in range(0, len(wires), 4):
        sheet = qrio.encode_grid(wires[i:i + 4], box_size=4)
        if any(recv.feed(raw) for raw in qrio.decode_all(sheet)):
            break

    # 確認
    assert recv.result() == ("photo.jpg", data)


def test_status_text_reports_progress():
    # 準備: 時計を差し替えて経過時間を固定する
    t = [0.0]
    recv = receiver.Receiver(clock=lambda: t[0])
    wires = _wires(os.urandom(5000), "", 4, 128, range(5))

    # 実行
    for wire in wires:
        recv.feed(wire)
    t[0] = 2.0
    text = recv.status_text()

    # 確認: 受信数・目安・速度が出る
    assert f"受信 5 / 目安 {recv.need()}枚" in text
    assert "実効 320 B/s" in text


def test_other_data_type_is_ignored():
    # 準備: ファイル以外の種類（Web 側の文字）の封書
    encoder = fountain.Encoder(b"hello", 128)
    wire = frame.encode(
        frame.Packet(
            frame.to_data_type("photon.text"), 1, 0, encoder.k, encoder.total_len, encoder.symbol(0)
        )
    )
    recv = receiver.Receiver()
    # 実行
    done = recv.feed(wire)
    # 確認: 受け取らず、転送も始めない
    assert not done
    assert recv.decoder is None
