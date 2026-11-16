"""QRの描画・復号の往復テスト（カメラ無し、生成画像で検証）。"""

import os
from photonrelay import qrio


def test_round_trip_sizes():
    # 準備・実行・確認: いくつかのサイズで生バイトが往復する
    for size in [50, 200, 500, 800]:
        data = os.urandom(size)
        assert qrio.decode(qrio.encode(data)) == data


def test_ecc_levels():
    # 準備
    data = os.urandom(200)
    # 実行・確認: 全 ECC レベルで往復する
    for ecc in qrio.Ecc:
        assert qrio.decode(qrio.encode(data, ecc=ecc)) == data


def test_version_grows_with_size():
    # 準備
    small = qrio.encode(os.urandom(50))
    large = qrio.encode(os.urandom(800))
    # 確認: box_size 固定なので、版が上がると画像も大きい
    assert large.size[0] > small.size[0]
