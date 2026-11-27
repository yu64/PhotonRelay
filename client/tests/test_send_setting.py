"""送信中のキー操作（並べる数と切り替えの間隔）。"""

from photonrelay import optical


def test_number_keys_pick_the_same_speeds_as_web():
    # 実行・確認: 1/2/3 は Web の低速・標準・高速と同じ組になる
    assert optical.to_send_setting(16, 50, "1") == (1, 250)
    assert optical.to_send_setting(1, 500, "2") == (4, 200)
    assert optical.to_send_setting(1, 500, "3") == (9, 100)


def test_plus_and_minus_step_the_grid_and_stop_at_the_ends():
    # 実行・確認: + / ; / = で増え、- で減り、端では止まる
    assert optical.to_send_setting(1, 100, "+") == (4, 100)
    assert optical.to_send_setting(4, 100, ";") == (9, 100)
    assert optical.to_send_setting(9, 100, "=") == (16, 100)
    assert optical.to_send_setting(16, 100, "+") == (16, 100)
    assert optical.to_send_setting(4, 100, "-") == (1, 100)
    assert optical.to_send_setting(1, 100, "-") == (1, 100)


def test_f_and_s_step_the_interval_and_stop_at_the_ends():
    # 実行・確認: f で短く、s で長くなり、端では止まる
    assert optical.to_send_setting(1, 100, "f") == (1, 50)
    assert optical.to_send_setting(1, 50, "f") == (1, 50)
    assert optical.to_send_setting(1, 100, "s") == (1, 150)
    assert optical.to_send_setting(1, 500, "s") == (1, 500)


def test_interval_off_the_list_moves_to_the_nearest_step():
    # 準備: --fps 7 で始めると、間隔は選択肢に無い 142.9ms になる
    interval = 1000 / 7

    # 実行・確認: 選択肢の中で、隣の値に移る
    assert optical.to_send_setting(1, interval, "f") == (1, 100)
    assert optical.to_send_setting(1, interval, "s") == (1, 150)


def test_other_keys_change_nothing():
    # 実行・確認: 関係ないキーや、キーを押していないとき（255）はそのまま
    assert optical.to_send_setting(4, 200, "x") == (4, 200)
    assert optical.to_send_setting(4, 200, chr(255)) == (4, 200)
