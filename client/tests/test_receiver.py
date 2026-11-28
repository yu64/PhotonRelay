"""受信の中核（セッション切替・重複・複数QR）を、カメラ無しで確かめる。"""

import os

import pytest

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


def _wire(session_id, seed, k, total_len, payload):
    # CRC は正しいが、中身は好きに決めた封書を作る（細工した QR の代わり）
    return frame.encode(
        frame.Packet(frame.FILE_DATA_TYPE, session_id, seed, k, total_len, payload)
    )


@pytest.fixture
def no_decoder(monkeypatch):
    # 準備: デコーダを作ろうとしたら止める（巨大な配列を本当に作らせない）
    calls = []

    def decoder(k, total_len, *args):
        calls.append((k, total_len))
        raise AssertionError(f"デコーダを作った（k={k}, total_len={total_len}）")

    monkeypatch.setattr(receiver.fountain, "Decoder", decoder)
    return calls


@pytest.mark.parametrize(
    ("k", "total_len", "payload_len"),
    [
        (0, 0, 128),  # k が 0
        (0xFFFFFFFF, 0xFFFFFFFF, 1),  # k は total_len と合うが、上限を超える
        (receiver.MAX_BLOCK_COUNT + 1, (receiver.MAX_BLOCK_COUNT + 1) * 16, 16),  # k だけ上限を超える
        (
            fountain.count_blocks(receiver.MAX_BODY_LENGTH + 1, 1024),
            receiver.MAX_BODY_LENGTH + 1,
            1024,
        ),  # total_len だけ上限を超える
        (5, 100, 128),  # k が total_len と食い違う
        (1, 0, 0),  # payload が空
    ],
)
def test_malformed_frames_are_counted_as_bad(no_decoder, k, total_len, payload_len):
    # 準備
    wire = _wire(3, 0, k, total_len, bytes(payload_len))
    recv = receiver.Receiver()

    # 実行
    done = recv.feed(wire)

    # 確認: 落ちず、デコーダも作らず、不正として数える
    assert done is False
    assert no_decoder == []
    assert recv.decoder is None
    assert recv.reads_bad == 1
    assert "不正 1" in recv.status_text()


def _same_k_block(total_len, block_size):
    # block の数（k）が同じになる、別の block の大きさを探す
    k = fountain.count_blocks(total_len, block_size)
    for other in range(block_size - 1, 0, -1):
        if fountain.count_blocks(total_len, other) == k:
            return other
    raise AssertionError("見つからない")


def _intruders(kind, total_len, session_id):
    # 同じ session_id の、長さの食い違う別の送信の封書
    if kind == "payload":
        # k と total_len は同じで、payload の長さだけ違う
        block = _same_k_block(total_len, 128)
        encoder = fountain.Encoder(os.urandom(total_len), block)
    elif kind == "total_len":
        # block は同じで、total_len（と k）が違う
        encoder = fountain.Encoder(os.urandom(total_len + 1000), 128)
    else:
        # block は同じで、k だけ同じに見え total_len が少し違う
        encoder = fountain.Encoder(os.urandom(total_len - 1), 128)
    return [
        _wire(session_id, seed, encoder.k, encoder.total_len, encoder.symbol(seed))
        for seed in range(1000, 1060)
    ]


@pytest.mark.parametrize("kind", ["payload", "total_len", "total_len_same_k"])
def test_mismatched_frames_in_same_session_are_counted_as_bad(kind):
    # 準備: 受けている転送と同じ session_id の、長さの食い違う封書が混ざる
    data = os.urandom(3000)
    wires = _wires(data, "s1.zip", 7, 128, range(400))
    total_len = len(envelope.wrap("s1.zip", data))
    intruders = _intruders(kind, total_len, 7)
    recv = receiver.Receiver()

    # 実行
    for wire in wires[:5]:
        recv.feed(wire)
    for wire in intruders:
        recv.feed(wire)
    for wire in wires[5:]:
        if recv.feed(wire):
            break

    # 確認: 落ちず、食い違う封書は不正として数えて捨て、元の転送が正しく戻る
    assert recv.reads_bad == len(intruders)
    assert recv.result() == ("s1.zip", data)
