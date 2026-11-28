"""vectors.json（固定ゴールデン）に対する照合。

Python 実装がこの固定バイト列を再現するかを確かめる。ミューテーションで実装を
変えるとベクタと食い違うので、コーデックの変異を高確率で殺せる。
"""

import json
import os

from photonrelay import envelope, frame, fountain, optical, receiver

_PATH = os.path.join(os.path.dirname(__file__), "vectors.json")
with open(_PATH) as _f:
    V = json.load(_f)


def test_fountain_encode_golden():
    # 準備・実行・確認: 各ケースの symbol が固定ベクタと一致する
    for case in V["cases"]:
        data = bytes.fromhex(case["dataHex"])
        encoder = fountain.Encoder(data, case["blockSize"])
        assert encoder.k == case["k"]
        assert encoder.total_len == case["totalLen"]
        for row in case["fountain"]:
            assert encoder.symbol(row["seed"]).hex() == row["symbolHex"]


def test_fountain_decode_golden():
    # 準備・実行・確認: 固定 symbol から元データを復元できる
    for case in V["cases"]:
        decoder = fountain.Decoder(case["k"], case["totalLen"])
        for row in case["fountain"]:
            decoder.add_symbol(row["seed"], bytes.fromhex(row["symbolHex"]))
            if decoder.is_done():
                break
        assert decoder.is_done()
        assert decoder.result().hex() == case["dataHex"]


def test_fountain_cdf_edge_golden():
    # 準備・実行・確認: CDF の境界に当たる seed の symbol が固定ベクタと一致する
    # （合計の丸めが Python の版で変わると、この seed の次数が変わる）
    for edge in V["cdfEdges"]:
        data = bytes.fromhex(edge["dataHex"])
        encoder = fountain.Encoder(data, edge["blockSize"])
        assert encoder.k == edge["k"]
        for row in edge["fountain"]:
            assert encoder.symbol(row["seed"]).hex() == row["symbolHex"]


def test_frame_golden_all_fields():
    # 準備・実行・確認: encode が固定 wire と一致し、decode が全フィールドを復元する
    for f in V["frames"]:
        payload = bytes.fromhex(f["payloadHex"])
        packet = frame.Packet(
            f["data_type"],
            f["session_id"],
            f["seed"],
            f["k"],
            f["total_len"],
            payload,
        )
        assert frame.encode(packet).hex() == f["wireHex"]
        decoded = frame.decode(bytes.fromhex(f["wireHex"]))
        assert decoded.data_type == f["data_type"]
        assert decoded.session_id == f["session_id"]
        assert decoded.seed == f["seed"]
        assert decoded.k == f["k"]
        assert decoded.total_len == f["total_len"]
        assert decoded.payload == payload


def test_envelope_golden():
    # 準備・実行・確認: 封筒が固定バイトと一致し、往復で名前とデータが戻る
    for e in V["envelopes"]:
        data = bytes.fromhex(e["dataHex"])
        assert envelope.wrap(e["name"], data).hex() == e["wrappedHex"]
        assert envelope.unwrap(bytes.fromhex(e["wrappedHex"])) == (e["name"], data)


def test_data_type_golden():
    # 準備・実行・確認: 種類の名前から作る data_type が固定ベクタと一致する
    for d in V["dataTypes"]:
        assert frame.to_data_type(d["name"]) == d["dataType"]


def test_send_limit_golden():
    # 確認: 送れる大きさの上限が固定ベクタと一致する（TS の側は photon-core の値と照らす）
    assert optical.MAX_SEND_LENGTH == V["maxSendLength"]


def test_receive_limit_golden():
    # 確認: 受け取る本体の大きさと k の上限が固定ベクタと一致する（TS の側は photon-core の値と照らす）
    assert receiver.MAX_BODY_LENGTH == V["maxBodyLength"]
    assert receiver.MAX_BLOCK_COUNT == V["maxBlockCount"]


def test_complete_count_golden():
    # 確認: 要る枚数の目安が固定ベクタと一致する（TS の側は countToComplete と照らす）
    for row in V["completeCounts"]:
        assert fountain.estimate_need(row["k"]) == row["count"]
