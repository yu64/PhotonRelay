"""Python のミューテーション（cosmic-ray）を、部品ごとに写しの中で同時に流す。

cosmic-ray は対象のファイルをその場で書き換える。途中で止まると書き換わったファイルが残るので、
作業ツリーでは流さない。client/ と parity/ を OS の一時フォルダに写し、写しの中で init・exec する。
部品ごとに変異の一覧を作ってから SHARD_SIZE 個ほどずつの組に分け、組ごとに写しを作って同時に流す。
写しは終わったら（Ctrl+C でも）消す。

部品ごとに、その部品を確かめるテストと ../parity/test_parity.py だけを流す（PART_TESTS）。
テストは uv run を通さず、この道具を動かしている Python で直接流す。
photonrelay は venv に editable で入っていて作業ツリーを指すので、PYTHONPATH を写しの client にし、
写しの photonrelay を読んでいることを確かめてから流す。

  npm run mutation:py                          # 全部の部品
  npm run mutation:py -- --only base45,session # 一部の部品だけ
  npm run mutation:py -- --jobs 2              # 同時に流す数

結果は client/.cosmic-ray/result.json にも書く（git では無視する場所）。
"""

import argparse
import concurrent.futures
import json
import math
import os
import shlex
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
CLIENT_DIR = ROOT_DIR / "client"
PARITY_DIR = ROOT_DIR / "parity"
RESULT_PATH = CLIENT_DIR / ".cosmic-ray" / "result.json"

# どの部品にもあわせて流す、TS とのバイト一致のテスト（写しの client から見た位置）
PARITY_TEST = "../parity/test_parity.py"

# 部品（photonrelay/<部品>.py）と、それを確かめるテスト（写しの client から見た位置）。
# optical.py はカメラが要るので対象にしない。qrio.py はまだ入れていない
PART_TESTS = {
    "frame": ["tests/test_frame.py"],
    "fountain": ["tests/test_fountain.py"],
    "envelope": ["tests/test_envelope.py"],
    "base45": ["tests/test_base45.py"],
    "receiver": ["tests/test_receiver.py", "tests/test_console.py"],
    "session": ["tests/test_t0_loopback.py", "tests/test_session.py"],
}

# pytest-timeout の秒数。無限に回る変異（envelope.to_unique_path の "n += 0" など）を pytest が自分で止める
TEST_TIMEOUT = 20
# cosmic-ray の秒数。TEST_TIMEOUT より長くし、ふだんは pytest-timeout の方で止まるようにする
MUTANT_TIMEOUT = 30.0

# 1つの写しで流す変異の数。部品ごとの変異の数の差（fountain は他の数倍）があっても、CPU を遊ばせない
SHARD_SIZE = 40

# 写しの client に置く、cosmic-ray の設定と結果の DB の名前
CONFIG_NAME = "mutation.toml"
SESSION_NAME = "session.sqlite"

# pytest を動かす一行。cosmic-ray は stdout しか残さないので、stderr を stdout に寄せる。
# Windows の pytest-timeout は "Timeout" の見出しを stderr に出して終わるので、こうしないと時間切れが分からない
PYTEST_CODE = "import os, sys, pytest; os.dup2(1, 2); sys.exit(pytest.console_main())"

# 写さないもの（作業ツリーの生成物・前の結果・大きい node_modules）
COPY_IGNORE = shutil.ignore_patterns(
    "__pycache__", ".pytest_cache", "*.egg-info", ".cosmic-ray", "cr.sqlite", "node_modules"
)

OUTCOMES = ["killed", "survived", "timeout", "incompetent"]
OUTCOME_LABELS = {
    "total": "合計",
    "killed": "殺せた",
    "survived": "生き残った",
    "timeout": "時間切れ",
    "incompetent": "判定できない",
}

_running = set()
_running_lock = threading.Lock()


class ToolError(Exception):
    """流す前の確かめで止めるときのエラー。"""


def parse_only(text):
    # --only の "base45,session" を部品の一覧にする。知らない部品なら ToolError。並びは PART_TESTS の順
    if not text:
        return list(PART_TESTS)
    names = [n.strip() for n in text.split(",") if n.strip()]
    unknown = [n for n in names if n not in PART_TESTS]
    if unknown:
        raise ToolError(f"知らない部品: {', '.join(unknown)}（使えるのは {', '.join(PART_TESTS)}）")
    return [n for n in PART_TESTS if n in names]


def to_python_args(python):
    # テストと、写しを読んでいるかの確かめに共通の、Python の起動の仕方。
    # 素の "python" は Windows では venv でない Python（pytest が無い）になり、全部が「殺せた」になるので、
    # この道具を動かしている Python を使う。-X utf8: 失敗したテストは日本語を出し、cp932 だと「判定できない」になる
    return [Path(python).as_posix(), "-X", "utf8"]


def to_test_args(python, part):
    # 部品のテストを流すコマンド（引数の並び）
    return [
        *to_python_args(python), "-c", PYTEST_CODE,
        PARITY_TEST, *PART_TESTS[part],
        "-x", "-q", f"--timeout={TEST_TIMEOUT}", "-p", "no:cacheprovider",
    ]


def to_config(part, python):
    # 写しの client に置く cosmic-ray の設定（toml の文字列）。
    # cosmic-ray は test-command を shlex.split で割るので、パスは / にして引用符で囲む
    command = shlex.join(to_test_args(python, part))
    return "\n".join([
        "[cosmic-ray]",
        f"module-path = {json.dumps(f'photonrelay/{part}.py')}",
        f"timeout = {MUTANT_TIMEOUT}",
        "excluded-modules = []",
        f"test-command = {json.dumps(command)}",
        "",
        "[cosmic-ray.distributor]",
        'name = "local"',
        "",
    ])


def to_outcome(test_outcome, worker_outcome, output):
    # cosmic-ray の結果を killed / survived / timeout / incompetent のどれかにする。
    # cosmic-ray は時間切れも killed にするので、出力で見分ける
    if worker_outcome != "normal" or test_outcome == "incompetent":
        return "incompetent"
    if test_outcome == "survived":
        return "survived"
    text = output or ""
    if text == "timeout" or "+ Timeout +" in text:
        return "timeout"
    return "killed"


def to_change(diff):
    # unified diff から、変えた行を "前 -> 後" の一行にする
    removed = []
    added = []
    for line in (diff or "").splitlines():
        if line.startswith(("---", "+++")):
            continue
        text = line[1:].strip()
        if line.startswith("-") and text:
            removed.append(text)
        elif line.startswith("+") and text:
            added.append(text)
    return f"{' / '.join(removed)} -> {' / '.join(added)}"


def summarize(mutants):
    # 変異の一覧から、合計と結果ごとの数を出す
    counts = {"total": len(mutants)}
    for outcome in OUTCOMES:
        counts[outcome] = sum(1 for m in mutants if m["outcome"] == outcome)
    return counts


def format_report(parts, seconds):
    # 部品ごとの数の表と、生き残った変異の一覧を、出す行の並びにする
    keys = ["total", *OUTCOMES]
    lines = ["部品        " + "  ".join(OUTCOME_LABELS[k] for k in keys) + "  秒"]
    for p in parts:
        cells = "  ".join(str(p["counts"][k]).rjust(len(OUTCOME_LABELS[k]) * 2) for k in keys)
        lines.append(f"{p['part']:<10}  {cells}  {p['seconds']:.0f}")
    total = {k: sum(p["counts"][k] for p in parts) for k in keys}
    cells = "  ".join(str(total[k]).rjust(len(OUTCOME_LABELS[k]) * 2) for k in keys)
    lines.append(f"{'全体':<8}  {cells}  {seconds:.0f}")
    for p in parts:
        survivors = [m for m in p["mutants"] if m["outcome"] == "survived"]
        if not survivors:
            continue
        lines.append("")
        lines.append(f"生き残った変異（{p['part']}）:")
        for m in survivors:
            lines.append(f"  {m['file']}:{m['line']}  {m['operator']}  {m['change']}")
    return lines


def _run(args, cwd, env):
    # 子のプロセスを動かし、(終了コード, 出力) を返す。Ctrl+C のときに止められるよう覚えておく
    proc = subprocess.Popen(
        args, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        start_new_session=os.name != "nt",
    )
    with _running_lock:
        _running.add(proc)
    try:
        out, _ = proc.communicate()
    finally:
        with _running_lock:
            _running.discard(proc)
    return proc.returncode, out.decode("utf-8", errors="replace")


def _kill_running():
    # 動いている子のプロセスを、その下のプロセスごと止める
    with _running_lock:
        procs = list(_running)
    for proc in procs:
        if proc.poll() is not None:
            continue
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
        else:
            try:
                os.killpg(proc.pid, 9)
            except OSError:
                proc.kill()


def _remove_tree(path):
    # 写しを消す。Windows では止めた直後のファイルがまだ掴まれていることがあるので、少し待って何度か試す
    for _ in range(10):
        shutil.rmtree(path, ignore_errors=True)
        if not path.exists():
            return
        time.sleep(0.5)
    print(f"写しを消せませんでした: {path}", file=sys.stderr)


def make_copy(work_dir):
    # client/ と parity/ を work_dir に写す（../parity の位置を保つ）。写しの client を返す
    shutil.copytree(CLIENT_DIR, work_dir / "client", ignore=COPY_IGNORE)
    shutil.copytree(PARITY_DIR, work_dir / "parity", ignore=COPY_IGNORE)
    return work_dir / "client"


def to_env(client_copy):
    # 写しの photonrelay を読ませる環境変数
    env = dict(os.environ)
    env["PYTHONPATH"] = os.pathsep.join([str(client_copy), *filter(None, [env.get("PYTHONPATH")])])
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["PYTHONUTF8"] = "1"
    return env


def check_reads_copy(python, part, client_copy, env):
    # テストと同じ場所・同じ環境で photonrelay.<部品> を読み、写しの中のファイルかを確かめる。違えば ToolError
    code = f"import photonrelay.{part} as m; print(m.__file__)"
    status, out = _run([*to_python_args(python), "-c", code], client_copy, env)
    lines = out.strip().splitlines()
    if status != 0 or not lines:
        raise ToolError(f"{part}: photonrelay を読めませんでした\n{out}")
    loaded = Path(lines[-1]).resolve()
    if not loaded.is_relative_to(client_copy.resolve()):
        raise ToolError(f"{part}: 写しでなく {loaded} を読んでいます。変異が効かないので止めます")
    return loaded


def read_mutants(session_path):
    # cosmic-ray の結果の DB から、変異ごとの結果を読む
    from cosmic_ray.work_db import WorkDB, use_db

    mutants = []
    with use_db(str(session_path), WorkDB.Mode.open) as db:
        for item, result in db.completed_work_items:
            for spec in item.mutations:
                mutants.append({
                    "file": spec.module_path.as_posix(),
                    "line": spec.start_pos[0],
                    "operator": spec.operator_name,
                    "occurrence": spec.occurrence,
                    "outcome": to_outcome(result.test_outcome, result.worker_outcome, result.output),
                    "change": to_change(result.diff),
                })
    return mutants


def count_progress(session_path):
    # 流している途中の (済んだ数, 全部の数)。DB がまだ無ければ None
    if not session_path.exists():
        return None
    try:
        with sqlite3.connect(f"file:{session_path.as_posix()}?mode=ro", uri=True) as con:
            done = con.execute("select count(*) from work_results").fetchone()[0]
            total = con.execute("select count(*) from work_items").fetchone()[0]
    except sqlite3.Error:
        return None
    return done, total


def split_items(items, size):
    # 変異の一覧を、size 個ほどずつの組に分ける。重い所が1つの組に固まらないよう、互い違いに配る
    count = max(1, math.ceil(len(items) / size))
    return [items[k::count] for k in range(count)]


def _prepare_copy(python, part, work_dir):
    # 写しを作り、写しの photonrelay を読むことを確かめ、cosmic-ray の設定を置く。(写しの client, 環境変数, 読んだファイル)
    client_copy = make_copy(work_dir)
    env = to_env(client_copy)
    loaded = check_reads_copy(python, part, client_copy, env)
    (client_copy / CONFIG_NAME).write_text(to_config(part, python), encoding="utf-8")
    return client_copy, env, loaded


def _cosmic_ray(python, command, client_copy, env, part, db_name):
    # 写しの中で cosmic-ray の init か exec を動かす。失敗したら ToolError
    args = [*to_python_args(python), "-m", "cosmic_ray.cli", command, CONFIG_NAME, db_name]
    status, out = _run(args, client_copy, env)
    if status != 0:
        raise ToolError(f"{part}: cosmic-ray {command} が失敗しました\n{out}")


def plan_part(python, part, work_root):
    # 1つの部品の変異の一覧を作る。その前に、変異の無い写しでテストが通ることを確かめる
    # （通らなければ全部が「殺せた」になってしまう）
    from cosmic_ray.work_db import WorkDB, use_db

    client_copy, env, loaded = _prepare_copy(python, part, work_root / part / "plan")
    status, out = _run(to_test_args(python, part), client_copy, env)
    if status != 0:
        raise ToolError(f"{part}: 変異の無い写しでテストが通りません\n{out}")
    _cosmic_ray(python, "init", client_copy, env, part, "plan.sqlite")
    with use_db(str(client_copy / "plan.sqlite"), WorkDB.Mode.open) as db:
        items = sorted(db.work_items, key=lambda item: item.job_id)
    return items, loaded


def run_shard(python, part, index, items, work_root):
    # 変異の組を1つ、自分の写しの中で exec し、変異ごとの結果を返す
    from cosmic_ray.work_db import use_db

    client_copy, env, _ = _prepare_copy(python, part, work_root / part / str(index))
    with use_db(str(client_copy / SESSION_NAME)) as db:
        db.add_work_items(items)
    _cosmic_ray(python, "exec", client_copy, env, part, SESSION_NAME)
    return read_mutants(client_copy / SESSION_NAME)


def _print_progress(work_root, shard_counts):
    # 流している途中の部品ごとの (済んだ数/全部の数) を出す
    cells = []
    for part, count in shard_counts.items():
        done = total = 0
        for index in range(count):
            progress = count_progress(work_root / part / str(index) / "client" / SESSION_NAME)
            if progress:
                done += progress[0]
                total += progress[1]
        if total:
            cells.append(f"{part} {done}/{total}")
    if cells:
        print("途中: " + "、".join(cells), flush=True)


def run_all(python, parts, jobs):
    # 部品ごとに変異の一覧を作り、組に分けて jobs 個まで同時に流す。PART_TESTS の順に部品ごとの結果を返す
    work_root = Path(tempfile.mkdtemp(prefix="photonrelay-mutation-"))
    print(f"写し: {work_root}", flush=True)
    started = time.monotonic()
    results = {p: {"part": p, "tests": [PARITY_TEST, *PART_TESTS[p]], "mutants": []} for p in parts}
    shard_counts = {}
    remaining = {}
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=jobs)
    try:
        plans = {pool.submit(plan_part, python, p, work_root): p for p in parts}
        shards = {}
        pending = set(plans)
        last_progress = time.monotonic()
        while pending:
            # 短く区切って待つ（Windows でも Ctrl+C を受け取れるように）
            done, pending = concurrent.futures.wait(pending, timeout=0.5)
            for future in done:
                if future in plans:
                    part = plans[future]
                    items, loaded = future.result()
                    results[part]["loaded"] = str(loaded)
                    groups = split_items(items, SHARD_SIZE)
                    shard_counts[part] = len(groups)
                    remaining[part] = len(groups)
                    for index, group in enumerate(groups):
                        shard = pool.submit(run_shard, python, part, index, group, work_root)
                        shards[shard] = part
                        pending.add(shard)
                    continue
                part = shards[future]
                results[part]["mutants"] += future.result()
                remaining[part] -= 1
                if remaining[part] == 0:
                    result = results[part]
                    result["mutants"].sort(key=lambda m: (m["line"], m["operator"], m["occurrence"]))
                    result["counts"] = summarize(result["mutants"])
                    result["seconds"] = time.monotonic() - started
                    print(f"済み {part}: 合計 {result['counts']['total']}・生き残った {result['counts']['survived']}"
                          f"（始めから {result['seconds']:.0f} 秒）", flush=True)
            if pending and time.monotonic() - last_progress >= 60:
                last_progress = time.monotonic()
                _print_progress(work_root, shard_counts)
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
        _kill_running()
        pool.shutdown(wait=True)
        _remove_tree(work_root)
    return [results[p] for p in parts]


def main():
    # Windows の cp932 のコンソールでも落ちないよう、出せない文字は「?」にする
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
    parser = argparse.ArgumentParser(description="photonrelay のミューテーション（cosmic-ray）を部品ごとに流す")
    parser.add_argument("--only", default=None, help=f"流す部品をカンマで区切る（{','.join(PART_TESTS)}）")
    parser.add_argument("--jobs", type=int, default=None, help="同時に流す写しの数（既定: CPU の数）")
    args = parser.parse_args()

    try:
        parts = parse_only(args.only)
        jobs = max(1, args.jobs or os.cpu_count() or 1)
        started = time.monotonic()
        results = run_all(sys.executable, parts, jobs)
    except ToolError as exc:
        print(exc, file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("止めました（写しは消しました）", file=sys.stderr)
        sys.exit(130)
    seconds = time.monotonic() - started

    print()
    for line in format_report(results, seconds):
        print(line)
    RESULT_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULT_PATH.write_text(
        json.dumps({"seconds": seconds, "jobs": jobs, "parts": results}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"\n結果: {RESULT_PATH}")


if __name__ == "__main__":
    main()
