"""LT符号（噴水符号）の自前実装（設計書 §10）。

レートレス符号なので、任意の K(1+ε) 個の symbol が揃えば元データを復元できる。
エンコーダとデコーダは決定的な PRNG(seed) を共有し、各 symbol が XOR した
source block の集合を seed から再現する。Web（TS 版）とバイト一致させるため、
PRNG と分布は仕様で固定し、parity/vectors.json で両側を照合する。
"""

import math


_MASK64 = (1 << 64) - 1
_U32 = 1 << 32

# Robust Soliton 分布の既定パラメータ
DEFAULT_BLOCK_SIZE = 256
DEFAULT_C = 0.1
DEFAULT_DELTA = 0.5


def count_blocks(total_len, block_size):
    # 本体を block_size ずつに切ったときの block の数（Web の countBlocks と同じ）。
    # 空の本体でも block は1つにする
    return max(1, math.ceil(total_len / block_size))


def estimate_need(k, c=DEFAULT_C, delta=DEFAULT_DELTA):
    # 復元に要るユニーク枚数の目安。seed 0 から順に入れたとき、何枚で揃うか。
    # どの block を XOR するかは seed と k だけで決まるので、中身を使わず block の番号だけで
    # peeling をなぞって数える（Web の LubyTransform の countToComplete と同じ数え方。parity/ で照らす）。
    # 飛び飛びに読むと前後するので、上限ではない
    cdf = _build_cdf(k, c, delta)
    decoded = [False] * k
    # block ごとに、それを未知として含む symbol
    waiting = [[] for _ in range(k)]
    count = 0
    seed = 0
    while True:
        unknown = {i for i in _selection(seed, k, cdf) if not decoded[i]}
        for i in unknown:
            waiting[i].append(unknown)
        queue = [unknown] if len(unknown) == 1 else []
        while queue:
            symbol = queue.pop()
            if len(symbol) != 1:
                continue
            i = next(iter(symbol))
            decoded[i] = True
            count += 1
            for other in waiting[i]:
                other.discard(i)
                if len(other) == 1:
                    queue.append(other)
            waiting[i] = []
        if count == k:
            return seed + 1
        seed += 1


# =============================================================================
# MARK: 決定的 PRNG（splitmix64）

class _Rng:
    """seed から再現できる軽量な決定的生成器。"""

    def __init__(self, seed):
        self._state = seed & _MASK64

    def next_u64(self):
        # splitmix64。state を進めて 64bit を返す
        self._state = (self._state + 0x9E3779B97F4A7C15) & _MASK64
        z = self._state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & _MASK64
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & _MASK64
        return (z ^ (z >> 31)) & _MASK64

    def next_below(self, n):
        # [0, n) の整数
        return self.next_u64() % n


# =============================================================================
# MARK: Robust Soliton 分布

def _build_cdf(k, c, delta):
    # 次数 d の累積分布を 2^32 スケールの整数で作る。
    # 浮動小数の重みを整数にそろえることで、JS との次数サンプリングを一致させる。
    if k == 1:
        # block が1枚なら次数は常に1
        return [0, _U32]
    rho = [0.0] * (k + 1)
    rho[1] = 1.0 / k
    for i in range(2, k + 1):
        rho[i] = 1.0 / (i * (i - 1))
    tau = [0.0] * (k + 1)
    r = c * math.log(k / delta) * math.sqrt(k)
    # スパイク位置 k/r は k を超えないよう丸める
    pivot = min(k, int(math.floor(k / r))) if r > 0 else 0
    for i in range(1, pivot):
        tau[i] = r / (i * k)
    if 1 <= pivot <= k:
        tau[pivot] = r * math.log(r / delta) / k
    weights = [rho[i] + tau[i] for i in range(k + 1)]
    # 合計は i=0 から順に足す素朴な加算にする（TS の createCdf と同じ丸め）。
    # sum() は Python 3.12 から補償付き加算になり、K=577 などで CDF が 1 ずれる
    total = 0.0
    for w in weights:
        total += w
    cdf = [0] * (k + 1)
    acc = 0.0
    for i in range(1, k + 1):
        acc += weights[i] / total
        cdf[i] = int(acc * _U32)
    cdf[k] = _U32  # 末尾は必ず全域にする
    return cdf


def _sample_degree(cdf, u32, k):
    # 32bit の一様値から次数 d を引く（整数比較）
    for d in range(1, k + 1):
        if u32 < cdf[d]:
            return d
    return k


def _pick_indices(rng, degree, k):
    # rng から、XOR 対象の source block を degree 個（重複なし）選ぶ
    if degree >= k:
        return list(range(k))
    chosen = set()
    while len(chosen) < degree:
        chosen.add(rng.next_below(k))
    return sorted(chosen)


def _selection(seed, k, cdf):
    # 1つの symbol が XOR する source block の集合を seed から再現する
    rng = _Rng(seed)
    u32 = rng.next_u64() >> 32
    degree = _sample_degree(cdf, u32, k)
    return _pick_indices(rng, degree, k)


# =============================================================================
# MARK: XOR

def _xor(a, b):
    # 同じ長さのバイト列どうしの XOR
    n = len(a)
    return (int.from_bytes(a, "big") ^ int.from_bytes(b, "big")).to_bytes(n, "big")


# =============================================================================
# MARK: エンコーダ

class Encoder:
    """元データを source block に分割し、seed ごとに symbol を生成する。"""

    def __init__(self, data, block_size=DEFAULT_BLOCK_SIZE, c=DEFAULT_C,
                 delta=DEFAULT_DELTA):
        self.total_len = len(data)
        self.block_size = block_size
        self.k = count_blocks(self.total_len, block_size)
        self._blocks = self._split(data, self.k, block_size)
        self._cdf = _build_cdf(self.k, c, delta)

    def symbol(self, seed):
        # seed から選んだ source block を XOR して symbol を1つ作る
        out = bytes(self.block_size)
        for i in _selection(seed, self.k, self._cdf):
            out = _xor(out, self._blocks[i])
        return out

    def _split(self, data, k, block_size):
        # 末尾を 0 で詰めて block_size 刻みに切る
        blocks = []
        for i in range(k):
            chunk = data[i * block_size:(i + 1) * block_size]
            if len(chunk) < block_size:
                chunk = chunk + bytes(block_size - len(chunk))
            blocks.append(chunk)
        return blocks


# =============================================================================
# MARK: デコーダ

class Decoder:
    """任意順の symbol を受け取り、peeling で元データを復元する。

    block サイズは symbol の長さから決まるので、ここでは受け取らない。
    """

    def __init__(self, k, total_len, c=DEFAULT_C, delta=DEFAULT_DELTA):
        self.k = k
        self.total_len = total_len
        self._cdf = _build_cdf(k, c, delta)
        self._decoded = [None] * k
        self._count = 0
        self._symbols = []

    def add_symbol(self, seed, payload):
        # symbol を取り込み、既知 block で簡約してから peeling を回す
        unknown = set()
        buf = payload
        for i in _selection(seed, self.k, self._cdf):
            if self._decoded[i] is not None:
                buf = _xor(buf, self._decoded[i])
            else:
                unknown.add(i)
        self._symbols.append([unknown, buf])
        self._reduce()
        return self.is_done()

    def is_done(self):
        # 全 block が確定したか
        return self._count == self.k

    def progress(self):
        # 復元済み block の割合（0.0〜1.0）
        return self._count / self.k

    def result(self):
        # 復元した全 block を連結し、元の長さに切り詰める
        if not self.is_done():
            raise ValueError("まだ復元できていない")
        return b"".join(self._decoded)[:self.total_len]

    def _reduce(self):
        # 次数1の symbol から block を確定し、他の symbol へ伝播する
        progress = True
        while progress:
            progress = False
            for symbol in self._symbols:
                unknown, buf = symbol
                if len(unknown) != 1:
                    continue
                i = next(iter(unknown))
                unknown.clear()
                if self._decoded[i] is not None:
                    continue
                self._decoded[i] = buf
                self._count += 1
                self._apply(i)
                progress = True

    def _apply(self, i):
        # 確定した block i を、それを含む全 symbol から XOR で消す
        block = self._decoded[i]
        for symbol in self._symbols:
            unknown, buf = symbol
            if i in unknown:
                symbol[1] = _xor(buf, block)
                unknown.discard(i)
