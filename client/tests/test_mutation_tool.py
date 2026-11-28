"""ミューテーションの道具（tool/mutation.py）の、流さずに確かめられる部分。

道具はパッケージではないので、test_stage0.py と同じくファイルの位置から読む。
"""

import importlib.util
import os
import shlex
import tomllib

import pytest

CLIENT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL_PATH = os.path.join(CLIENT_DIR, "tool", "mutation.py")


def _load_tool():
    # tool/mutation.py をモジュールとして読む
    spec = importlib.util.spec_from_file_location("mutation_tool", TOOL_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


mutation = _load_tool()


def test_every_part_and_test_in_the_table_exists():
    # 準備・実行: 表の部品とテストのファイルを集める
    parts = [os.path.join(CLIENT_DIR, "photonrelay", f"{p}.py") for p in mutation.PART_TESTS]
    tests = [os.path.join(CLIENT_DIR, t) for ts in mutation.PART_TESTS.values() for t in ts]
    parity = os.path.join(CLIENT_DIR, mutation.PARITY_TEST)

    # 確認: どれも実在する（名前を変えたら表も直す）
    assert [p for p in parts + tests + [parity] if not os.path.isfile(p)] == []


def test_parse_only_keeps_table_order_and_rejects_unknown():
    # 準備・実行・確認: 指定が無ければ全部、あれば表の順に並べ、知らない名前は止める
    assert mutation.parse_only(None) == list(mutation.PART_TESTS)
    assert mutation.parse_only("session, base45") == ["base45", "session"]
    with pytest.raises(mutation.ToolError):
        mutation.parse_only("base45,optical")


def test_config_targets_one_part_and_its_tests():
    # 準備
    python = r"C:\Program Files\Python\python.exe"

    # 実行
    config = tomllib.loads(mutation.to_config("receiver", python))["cosmic-ray"]

    # 確認: その部品だけを変え、cosmic-ray が shlex で割ると、/ にしたパスとその部品のテストになる
    assert config["module-path"] == "photonrelay/receiver.py"
    assert config["timeout"] > mutation.TEST_TIMEOUT
    args = shlex.split(config["test-command"])
    assert args[0] == "C:/Program Files/Python/python.exe"
    assert args[args.index(mutation.PARITY_TEST):args.index("-x")] == [
        mutation.PARITY_TEST, "tests/test_receiver.py", "tests/test_console.py",
    ]
    assert f"--timeout={mutation.TEST_TIMEOUT}" in args


def test_outcome_tells_timeout_and_incompetent_apart():
    # 準備・実行・確認: cosmic-ray が killed にした時間切れを、出力で見分ける
    assert mutation.to_outcome("killed", "normal", "1 failed") == "killed"
    assert mutation.to_outcome("killed", "normal", "timeout") == "timeout"
    assert mutation.to_outcome("killed", "normal", "..\n+++++ Timeout +++++\n") == "timeout"
    assert mutation.to_outcome("survived", "normal", "1 passed") == "survived"
    assert mutation.to_outcome("incompetent", "normal", "") == "incompetent"
    assert mutation.to_outcome(None, "exception", "Traceback") == "incompetent"


def test_change_is_one_line_from_diff():
    # 準備
    diff = "--- mutation diff ---\n+++ a\n+++ b\n@@ -1 +1 @@\n-    return n << 16\n+    return n >> 16\n"

    # 実行・確認
    assert mutation.to_change(diff) == "return n << 16 -> return n >> 16"


def test_summarize_and_report_count_each_outcome():
    # 準備
    mutants = [
        {"file": "photonrelay/session.py", "line": 30, "operator": "core/A", "outcome": o, "change": "a -> b"}
        for o in ["killed", "killed", "survived", "timeout", "incompetent"]
    ]

    # 実行
    counts = mutation.summarize(mutants)
    lines = mutation.format_report([{"part": "session", "seconds": 3.0, "counts": counts, "mutants": mutants}], 3.0)

    # 確認: 数と、生き残った変異だけが一覧に出る
    assert counts == {"total": 5, "killed": 2, "survived": 1, "timeout": 1, "incompetent": 1}
    assert [line for line in lines if "photonrelay/session.py:30" in line] == [
        "  photonrelay/session.py:30  core/A  a -> b",
    ]


def test_split_items_covers_every_item_once_in_small_groups():
    # 準備
    items = list(range(101))

    # 実行
    groups = mutation.split_items(items, 40)

    # 確認: 40 個以下の組に分け、どの変異も一度だけ入る。空なら組は1つ
    assert [len(g) for g in groups] == [34, 34, 33]
    assert sorted(i for g in groups for i in g) == items
    assert mutation.split_items([], 40) == [[]]
