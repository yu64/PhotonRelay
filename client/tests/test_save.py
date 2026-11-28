"""受信の保存に失敗しても、復元したデータを失わないこと（カメラ無し）。"""

import os

import pytest

from photonrelay import envelope, fountain, frame, optical, receiver


def _done_receiver(data, name):
    # 封書を流して、復元し終えた Receiver を作る（カメラの代わり）
    encoder = fountain.Encoder(envelope.wrap(name, data), 128)
    recv = receiver.Receiver()
    seed = 0
    while not recv.is_done():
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
        seed += 1
    return recv


def _no_input(prompt=""):
    # 聞き直しに来たら失敗にする（カレントに保存し直せるはずの場面で使う）
    raise AssertionError("保存先を聞き直した")


def test_out_is_existing_folder_saves_as_default_name(tmp_path, monkeypatch):
    # 準備: --out . のように、既存のフォルダを渡す
    data = os.urandom(2000)
    recv = _done_receiver(data, "a.txt")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("builtins.input", _no_input)

    # 実行
    optical._save(recv, str(tmp_path))

    # 確認: 落ちずに、カレントへ result.bin として保存し直す
    assert (tmp_path / "result.bin").read_bytes() == data


def test_out_in_missing_folder_saves_as_default_name(tmp_path, monkeypatch):
    # 準備: 存在しないフォルダの中のパスを渡す。カレントには result.bin が既にある
    data = os.urandom(2000)
    recv = _done_receiver(data, "a.txt")
    (tmp_path / "result.bin").write_bytes(b"old")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("builtins.input", _no_input)

    # 実行
    optical._save(recv, str(tmp_path / "missing" / "a.txt"))

    # 確認: 既にある result.bin は上書きせず、番号を付けて保存する
    assert (tmp_path / "result.bin").read_bytes() == b"old"
    assert (tmp_path / "result (1).bin").read_bytes() == data


def test_too_long_sender_name_is_saved(tmp_path, monkeypatch):
    # 準備: Linux（255 バイト）でも Windows（255 文字）でも開けない長さの名前
    data = os.urandom(2000)
    recv = _done_receiver(data, "a" * 300 + ".txt")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("builtins.input", _no_input)

    # 実行
    optical._save(recv, None)

    # 確認: 拡張子を残した名前で、1つだけ保存される
    saved = os.listdir(tmp_path)
    assert len(saved) == 1
    assert saved[0].endswith(".txt")
    assert (tmp_path / saved[0]).read_bytes() == data


def test_asks_again_when_fallback_also_fails(tmp_path, monkeypatch, capsys):
    # 準備: --out も、カレントの result.bin も開けない
    # （どちらも同じ名前のフォルダがあるので開けない）
    data = os.urandom(2000)
    recv = _done_receiver(data, "a.txt")
    (tmp_path / "out").mkdir()
    (tmp_path / "blocked").mkdir()
    monkeypatch.setattr(optical, "_to_fallback_paths", lambda: [str(tmp_path / "blocked")])
    answers = iter([str(tmp_path / "missing" / "x.bin"), "", str(tmp_path / "picked.bin")])
    monkeypatch.setattr("builtins.input", lambda prompt="": next(answers))

    # 実行
    optical._save(recv, str(tmp_path / "out"))

    # 確認: 書けるまで聞き直して、最後に答えた場所に保存する。理由は短く出す
    assert (tmp_path / "picked.bin").read_bytes() == data
    assert "保存できない" in capsys.readouterr().out


def test_answered_folder_saves_inside_it(tmp_path, monkeypatch):
    # 準備: 聞き直しにフォルダを答える
    data = os.urandom(2000)
    recv = _done_receiver(data, "a.txt")
    (tmp_path / "blocked").mkdir()
    (tmp_path / "picked").mkdir()
    monkeypatch.setattr(optical, "_to_fallback_paths", lambda: [str(tmp_path / "blocked")])
    monkeypatch.setattr("builtins.input", lambda prompt="": str(tmp_path / "picked"))

    # 実行
    optical._save(recv, str(tmp_path / "blocked"))

    # 確認: そのフォルダの中に result.bin として保存する
    assert (tmp_path / "picked" / "result.bin").read_bytes() == data


def test_gives_up_quietly_when_input_is_closed(tmp_path, monkeypatch, capsys):
    # 準備: どこにも書けず、標準入力も閉じている
    recv = _done_receiver(os.urandom(2000), "a.txt")
    (tmp_path / "blocked").mkdir()
    monkeypatch.setattr(optical, "_to_fallback_paths", lambda: [str(tmp_path / "blocked")])

    def closed(prompt=""):
        raise EOFError

    monkeypatch.setattr("builtins.input", closed)

    # 実行
    optical._save(recv, str(tmp_path / "blocked"))

    # 確認: トレースバックで落ちず、保存できなかったことを出す
    assert "保存できなかった" in capsys.readouterr().out


@pytest.mark.parametrize("name", ["a" * 300 + ".txt", "あ" * 300 + ".pdf"])
def test_safe_file_name_is_cut_keeping_extension(name):
    # 実行
    safe = envelope.to_safe_file_name(name)

    # 確認: どの OS でも開ける長さに切り、拡張子は残す
    assert len(safe.encode("utf-8")) <= envelope.MAX_FILE_NAME_BYTES
    assert safe.endswith(os.path.splitext(name)[1])
    assert safe[0] == name[0]


def test_safe_file_name_cuts_long_extension_as_part_of_name():
    # 準備: 拡張子の部分が長すぎる名前
    name = "a." + "b" * 300

    # 実行
    safe = envelope.to_safe_file_name(name)

    # 確認: 名前の頭から切る
    assert len(safe.encode("utf-8")) <= envelope.MAX_FILE_NAME_BYTES
    assert safe.startswith("a.b")
