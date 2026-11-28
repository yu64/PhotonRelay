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


def _blocks(session_id, seeds, total_len=2000, block_size=100):
    # 封筒に包まない本体を LT にした封書を作る（表示や数え方だけを見るとき用。k = total_len / block_size）
    encoder = fountain.Encoder(os.urandom(total_len), block_size)
    return [
        _wire(session_id, seed, encoder.k, encoder.total_len, encoder.symbol(seed))
        for seed in seeds
    ]


class _Clock:
    """差し替える時計。now に入れた時刻を返す。"""

    def __init__(self, now=0.0):
        self.now = now

    def __call__(self):
        return self.now


@pytest.mark.parametrize(
    ("total_len", "k", "payload_len"),
    [
        (5, 5, 1),  # payload が1バイト（下限ちょうど）
        (receiver.MAX_BODY_LENGTH, receiver.MAX_BODY_LENGTH // 1024, 1024),  # total_len が上限ちょうど
        (receiver.MAX_BLOCK_COUNT * 16, receiver.MAX_BLOCK_COUNT, 16),  # k が上限ちょうど
    ],
)
def test_well_formed_at_limits(total_len, k, payload_len):
    # 準備: 境目ちょうどの封書（上限を1つ超える側は test_malformed_frames_are_counted_as_bad で見る）
    packet = frame.Packet(frame.FILE_DATA_TYPE, 1, 0, k, total_len, bytes(payload_len))

    # 実行
    ok = receiver.is_well_formed(packet)

    # 確認: 正しい形として受け取る
    assert ok is True


@pytest.mark.parametrize(
    ("bytes_per_sec", "text"),
    [
        (0, "0 B/s"),
        (1023, "1023 B/s"),
        (1024, "1.0 KB/s"),
        (1076, "1.1 KB/s"),  # 1076 / 1024 = 1.0508
        (1280, "1.2 KB/s"),  # 1280 / 1024 = 1.25
        (1536, "1.5 KB/s"),
    ],
)
def test_to_rate_text(bytes_per_sec, text):
    # 実行・確認: 1024 B/s を境に KB/s で表す
    assert receiver.to_rate_text(bytes_per_sec) == text


def test_status_text_before_first_frame():
    # 準備
    recv = receiver.Receiver()
    before = recv.status_text()

    # 実行: 壊れた QR を1枚読む
    recv.feed(b"broken")

    # 確認: デコーダが無い間は待ちと不正の数だけを出す
    assert before == "QR待ち（不正 0）"
    assert recv.status_text() == "QR待ち（不正 1）"


def test_status_text_in_progress():
    # 準備: k=20（目安 42枚）。ユニーク5枚・重複2枚・不正1枚を、最初のユニークから2秒で読む
    clock = _Clock(10.0)
    recv = receiver.Receiver(clock=clock)
    wires = _blocks(4, range(5))

    # 実行
    for wire in wires:
        recv.feed(wire)
    recv.feed(wires[0])
    recv.feed(wires[1])
    recv.feed(b"broken")
    clock.now = 12.0
    text = recv.status_text()

    # 確認: 重複 2/8・不正 1/8 は切り捨ての%、速度は 5*100/2、残りは (42-5)/(5/2) の切り捨て+1
    assert text == (
        "受信 5 / 目安 42枚（K=20） | 重複 25% | 不正 12% | 実効 250 B/s | 残り約 15s"
    )


def test_status_text_after_need_is_reached():
    # 準備: 目安ちょうどの 42枚を、最初のユニークから4秒で読む
    clock = _Clock()
    recv = receiver.Receiver(clock=clock)

    # 実行
    for wire in _blocks(4, range(42)):
        recv.feed(wire)
    clock.now = 4.0
    text = recv.status_text()

    # 確認: 目安に届いたら残り時間の代わりに目安超えを出す。速度は 42*100/4 = 1050 B/s
    assert text == (
        "受信 42 / 目安 42枚（K=20） | 重複 0% | 実効 1.0 KB/s"
        " | 目安超え（LTは運で延びる。このまま続行）"
    )


@pytest.mark.parametrize(("seconds", "shows_rate"), [(0.3, False), (0.5, False), (0.6, True)])
def test_status_text_shows_rate_after_half_second(seconds, shows_rate):
    # 準備
    clock = _Clock()
    recv = receiver.Receiver(clock=clock)
    for wire in _blocks(4, range(5)):
        recv.feed(wire)

    # 実行
    clock.now = seconds
    text = recv.status_text()

    # 確認: 速度と残り時間は 0.5秒を超えてから出す
    assert text.startswith("受信 5 / 目安 42枚（K=20） | 重複 0%")
    assert ("実効" in text) is shows_rate
    assert ("残り約" in text) is shows_rate


def test_elapsed_and_rate_count_from_first_unique_frame():
    # 準備: 時刻 1.0 で壊れた QR、3.0 で最初のユニーク、4.0 で重複と2枚目を読む
    clock = _Clock(1.0)
    recv = receiver.Receiver(clock=clock)
    wires = _blocks(4, range(2))
    recv.feed(b"broken")
    clock.now = 3.0
    recv.feed(wires[0])
    before = (recv.elapsed(), recv.rate())
    clock.now = 4.0
    recv.feed(wires[0])
    recv.feed(wires[1])

    # 実行
    clock.now = 7.0
    after = (recv.elapsed(), recv.rate())

    # 確認: 経過は最初のユニーク（3.0）から数え、速度はユニーク2枚 * 100B / 4秒。経過が 0 なら速度も 0
    assert before == (0.0, 0.0)
    assert after == (4.0, 50.0)


def test_elapsed_and_rate_are_zero_before_any_frame():
    # 準備
    recv = receiver.Receiver(clock=_Clock(5.0))

    # 実行・確認
    assert recv.elapsed() == 0.0
    assert recv.rate() == 0.0


def test_need_follows_current_transfer():
    # 準備
    recv = receiver.Receiver()
    before = recv.need()

    # 実行: k=20 の転送のあと、k=10 の別の転送が始まる
    recv.feed(_blocks(1, [0])[0])
    first = recv.need()
    recv.feed(_blocks(2, [0], total_len=1000)[0])
    second = recv.need()

    # 確認: デコーダが無ければ 0、あれば今の転送の k から数えた目安
    assert before == 0
    assert first == fountain.estimate_need(20)
    assert second == fountain.estimate_need(10)


def test_reads_are_counted_by_kind():
    # 準備: ユニーク3枚・重複2枚・長さの食い違う封書1枚・壊れた QR 1枚・ファイル以外1枚
    recv = receiver.Receiver()
    wires = _blocks(4, range(3))
    other = _blocks(4, [9], total_len=3000)[0]
    text = frame.encode(frame.Packet(frame.to_data_type("photon.text"), 4, 0, 1, 1, b"a"))

    # 実行
    results = [recv.feed(wire) for wire in wires]
    results += [recv.feed(wires[0]), recv.feed(wires[2]), recv.feed(other)]
    results += [recv.feed(b"broken"), recv.feed(text)]

    # 確認: 重複も読めた数に入れ、食い違いと壊れたものは不正、ファイル以外はどこにも数えない
    assert results == [False] * 8
    assert (recv.unique_count(), recv.reads_ok, recv.dup_reads, recv.reads_bad) == (3, 5, 2, 2)


def test_feed_after_done_returns_true_without_counting():
    # 準備: 復元を終える
    data = os.urandom(300)
    recv = receiver.Receiver()
    for wire in _wires(data, "a.txt", 7, 128, range(400)):
        if recv.feed(wire):
            break
    counts = (recv.unique_count(), recv.reads_ok, recv.dup_reads, recv.reads_bad)

    # 実行: 終わった後に、壊れた QR と別の転送の封書を読む
    late = [recv.feed(b"broken"), recv.feed(_blocks(8, [0])[0])]

    # 確認: 完了のまま True を返し、数も転送も変わらない
    assert late == [True, True]
    assert (recv.unique_count(), recv.reads_ok, recv.dup_reads, recv.reads_bad) == counts
    assert recv.result() == ("a.txt", data)


def test_result_before_done_raises():
    # 準備
    recv = receiver.Receiver()
    recv.feed(_blocks(4, [0])[0])

    # 実行・確認
    with pytest.raises(RuntimeError):
        recv.result()


@pytest.mark.parametrize(
    ("uniq", "dups", "bads", "text"),
    [
        (1, 2, 0, "受信 1 / 目安 42枚（K=20） | 重複 66%"),  # 2/3 = 0.667
        (1, 0, 2, "受信 1 / 目安 42枚（K=20） | 重複 0% | 不正 66%"),  # 2/3 = 0.667
        (3, 0, 1, "受信 3 / 目安 42枚（K=20） | 重複 0% | 不正 25%"),  # 1/4 ちょうど
    ],
)
def test_status_text_percent_is_floored(uniq, dups, bads, text):
    # 準備: k=20 の転送を、時計を止めたまま読む（速度と残り時間は出ない）
    recv = receiver.Receiver(clock=_Clock())
    wires = _blocks(4, range(uniq))

    # 実行
    for wire in wires:
        recv.feed(wire)
    for _ in range(dups):
        recv.feed(wires[0])
    for _ in range(bads):
        recv.feed(b"broken")

    # 確認: 読んだ数（正しい + 不正）に対する割合を、切り捨てた % で出す
    assert recv.status_text() == text


@pytest.mark.parametrize(
    ("uniq", "seconds", "rest"),
    [
        (5, 1.0, "残り約 8s"),  # (42-5) / (5/1) = 7.4
        (5, 20.0, "残り約 149s"),  # (42-5) / (5/20) = 148。1秒に1枚より遅い
        (41, 410.0, "残り約 11s"),  # (42-41) / (41/410) = 1 / 0.1 = 10
    ],
)
def test_status_text_rest_seconds(uniq, seconds, rest):
    # 準備: k=20（目安 42枚）
    clock = _Clock()
    recv = receiver.Receiver(clock=clock)
    for wire in _blocks(4, range(uniq)):
        recv.feed(wire)

    # 実行
    clock.now = seconds
    text = recv.status_text()

    # 確認: 残り時間は (目安 - 受信) / 1秒あたりの枚数 の切り捨て + 1
    assert text.endswith(f" | {rest}")


def test_status_text_beyond_need_without_done():
    # 準備: seed 1849 から 43枚（目安 42枚を超える）では、k=20 の復元はまだ終わらない
    clock = _Clock()
    recv = receiver.Receiver(clock=clock)
    for wire in _blocks(4, range(1849, 1892)):
        recv.feed(wire)

    # 実行
    clock.now = 43.0
    text = recv.status_text()

    # 確認: 目安を超えても終わらないときは、残り時間でなく目安超えを出す
    assert not recv.is_done()
    assert text == (
        "受信 43 / 目安 42枚（K=20） | 重複 0% | 実効 100 B/s"
        " | 目安超え（LTは運で延びる。このまま続行）"
    )


@pytest.mark.parametrize(
    ("seconds", "rate"),
    [
        (0.5, 1000.0),  # 1秒に満たなくても数える
        (3.0, 500 / 3),  # 割り切れない
        (-1.0, 0.0),  # 時計が戻ったら 0
    ],
)
def test_rate_is_unique_bytes_per_second(seconds, rate):
    # 準備: 100B の symbol を5枚
    clock = _Clock()
    recv = receiver.Receiver(clock=clock)
    for wire in _blocks(4, range(5)):
        recv.feed(wire)

    # 実行
    clock.now = seconds

    # 確認
    assert recv.rate() == rate


def test_data_type_below_file_is_ignored():
    # 準備: ファイルの種類より番号の小さい、別の種類の封書
    encoder = fountain.Encoder(b"hello", 128)
    wire = frame.encode(
        frame.Packet(frame.FILE_DATA_TYPE - 1, 1, 0, encoder.k, encoder.total_len, encoder.symbol(0))
    )
    recv = receiver.Receiver()

    # 実行
    done = recv.feed(wire)

    # 確認
    assert done is False
    assert recv.decoder is None


def test_smaller_session_id_starts_new_transfer():
    # 準備: 番号の大きいセッションのあと、番号の小さいセッションが始まる
    recv = receiver.Receiver()
    recv.feed(_blocks(9, range(3))[0])

    # 実行
    recv.feed(_blocks(2, [0], total_len=1000)[0])

    # 確認: 番号の大小によらず、別のセッションとして作り直す
    assert recv.session_id == 2
    assert recv.decoder.k == 10
    assert recv.unique_count() == 1


def test_large_session_id_and_block_are_compared_by_value():
    # 準備: 小さい整数の使い回しに頼れない、大きな session_id と block の大きさ（300B）
    data = os.urandom(3000)
    wires = _wires(data, "big.bin", 0xBEEF, 300, range(400))
    recv = receiver.Receiver()

    # 実行
    for wire in wires:
        if recv.feed(wire):
            break

    # 確認: 封書ごとに読んだ値でも、同じ転送として数えて復元できる
    assert recv.reads_bad == 0
    assert recv.result() == ("big.bin", data)


def test_longer_payload_in_same_session_is_bad():
    # 準備: k=20・total_len=2000 で block が 100B の転送に、k と total_len が同じで block が 101B の封書が混ざる
    recv = receiver.Receiver()
    recv.feed(_blocks(4, [0])[0])
    longer = _blocks(4, [1], block_size=101)[0]

    # 実行
    done = recv.feed(longer)

    # 確認
    assert done is False
    assert recv.reads_bad == 1
    assert recv.unique_count() == 1
