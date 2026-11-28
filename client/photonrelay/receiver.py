"""受信の中核（カメラ非依存）。Web の受信と同じ規則で frame を LT 復号へ流す。

- session_id が変わったら新しい転送とみなし、デコーダを作り直す
- 同じ seed の重複は捨てる（復号に効くのはユニーク枚数だけ）
- 正しい送信から出てこない形の封書（k・total_len・payload の長さが合わない、上限を超える）と、
  同じ session_id なのに k・total_len・payload の長さが食い違う封書は、不正として数えて捨てる
- CRC 不正・重複・速度を数えて、詰まりの原因を見えるようにする
カメラや画面は optical 側が受け持ち、ここは生バイトを受け取るだけにする。
"""

import time

from . import envelope, fountain, frame

# 受け取る本体の大きさと block の数（k）の上限。Web の受信（photon-core の FrameEnvelopeFormat）と同じ。
# 封書のヘッダの k と total_len からデコーダの入れ物を作るので、上限が無いと、
# CRC を正しく付けて細工した1枚の QR で巨大な配列を作らされ、固まるか MemoryError になる。
# Web との一致は parity/ で見る
MAX_BODY_LENGTH = 16 * 1024 * 1024
MAX_BLOCK_COUNT = 65536


class Receiver:
    """1転送ぶんの受信状態。"""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self.reset()

    def reset(self):
        # 転送単位の状態を初期化する
        self.decoder = None
        self._need = None
        self.session_id = None
        self.seen_seeds = set()
        self.reads_ok = 0
        self.reads_bad = 0
        self.dup_reads = 0
        self.start_t = None
        self.symbol_bytes = 0

    def feed(self, raw):
        # QR 1枚ぶんの生バイトを取り込み、復元が完了したら True を返す
        if self.is_done():
            return True
        try:
            packet = frame.decode(raw)
        except ValueError:
            self.reads_bad += 1  # CRC/形式不正（誤読）
            return False
        # ファイル以外の種類（Web 側の文字など）は受け取らない
        if packet.data_type != frame.FILE_DATA_TYPE:
            return False
        if not is_well_formed(packet):
            self.reads_bad += 1  # 正しい送信から出てこない形（細工した QR など）
            return False
        if self.decoder is None or packet.session_id != self.session_id:
            self.reset()
            self.session_id = packet.session_id
            self.decoder = fountain.Decoder(packet.k, packet.total_len)
            self.symbol_bytes = len(packet.payload)
        # 同じ session_id でも、長さの食い違う封書は別の送信（番号がたまたま同じ）なので使わない。
        # k は total_len と payload の長さから決まるので、この2つを見れば足りる
        if (
            packet.total_len != self.decoder.total_len
            or len(packet.payload) != self.symbol_bytes
        ):
            self.reads_bad += 1
            return False
        self.reads_ok += 1
        if packet.seed in self.seen_seeds:
            self.dup_reads += 1
            return False
        if self.start_t is None:
            self.start_t = self._clock()
        self.seen_seeds.add(packet.seed)
        self.decoder.add_symbol(packet.seed, packet.payload)
        return self.is_done()

    def is_done(self):
        # 復元が終わったか
        return self.decoder is not None and self.decoder.is_done()

    def unique_count(self):
        # 受け取ったユニーク symbol の数
        return len(self.seen_seeds)

    def need(self):
        # 復元に要る枚数の目安（デコーダ未作成なら 0）
        # 数えるのに K に比例した時間がかかるので、転送ごとに1度だけ数える
        if self.decoder is None:
            return 0
        if self._need is None:
            self._need = fountain.estimate_need(self.decoder.k)
        return self._need

    def elapsed(self):
        # 最初のユニーク受信からの経過秒
        return 0.0 if self.start_t is None else self._clock() - self.start_t

    def rate(self):
        # 実効速度（ペイロード B/s）
        elapsed = self.elapsed()
        if elapsed <= 0:
            return 0.0
        return self.unique_count() * self.symbol_bytes / elapsed

    def status_text(self):
        # 1行の進捗表示（受信数・重複率・不正率・速度・残り時間）
        if self.decoder is None:
            return f"QR待ち（不正 {self.reads_bad}）"
        uniq = self.unique_count()
        need = self.need()
        total = self.reads_ok + self.reads_bad
        parts = [f"受信 {uniq} / 目安 {need}枚（K={self.decoder.k}）"]
        if total:
            parts.append(f"重複 {self.dup_reads * 100 // total}%")
            if self.reads_bad:
                parts.append(f"不正 {self.reads_bad * 100 // total}%")
        elapsed = self.elapsed()
        if elapsed > 0.5:
            parts.append(f"実効 {to_rate_text(self.rate())}")
            sym_rate = uniq / elapsed
            if uniq < need and sym_rate > 0:
                parts.append(f"残り約 {int((need - uniq) / sym_rate) + 1}s")
            elif uniq >= need:
                parts.append("目安超え（LTは運で延びる。このまま続行）")
        return " | ".join(parts)  # 区切りは ASCII（cp932 のコンソールでも出せる）

    def result(self):
        # 復元したデータを封筒から出して (ファイル名, データ) で返す
        if not self.is_done():
            raise RuntimeError("まだ復元できていない")
        return envelope.unwrap(self.decoder.result())


def is_well_formed(packet):
    # 正しい送信から出てくる形か（Web の FrameEnvelopeFormat の isWellFormed と同じ考え方）。
    # Web は封筒の block の大きさを決めて読むが、ここは最初の封書の payload の長さに合わせるので、
    # payload は空でなければよい。k は total_len と payload の長さから決まり、どちらも上限の中にある
    block_size = len(packet.payload)
    return (
        block_size >= 1
        and packet.total_len <= MAX_BODY_LENGTH
        and packet.k <= MAX_BLOCK_COUNT
        and packet.k == fountain.count_blocks(packet.total_len, block_size)
    )


def to_rate_text(bytes_per_sec):
    # 転送速度を読みやすい単位で表す
    if bytes_per_sec >= 1024:
        return f"{bytes_per_sec / 1024:.1f} KB/s"
    return f"{bytes_per_sec:.0f} B/s"
