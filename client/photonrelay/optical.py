"""光学の送受信（カメラ＋画面QR）。設計書 §4, §8, §12。

半二重なので1回の起動で片方向だけを担う。Web アプリと同じ形式でやり取りする。
  receive : カメラで QR を読み（1フレームに複数あれば全部）、LT 復号してファイルへ。
            保存名は送信側が封筒に入れたファイル名（--out で上書き指定）。
  send    : ファイル名を封筒に入れて LT 符号化し、画面に QR（格子で複数枚）をループ表示。
stage-0 で入れた stage-1 も、uv で動かす client も、ここを共通で使う。
"""

import argparse
import os
import sys
import tempfile
import time

import cv2
import numpy as np

from . import envelope, fountain, frame, qrio, receiver, session

# Web 側の EnvelopeFormat.FRAME と同じ。B が違うと Web 側は別の封筒とみなして読まない。
# Web は 256 しか読まないので、送信の block はこれに固定する（--block では変えられない）
DEFAULT_SEND_BLOCK = 256
# 送れる大きさの上限（バイト）。Web の送信と同じ（photon-core の MAX_SEND_LENGTH）。
# Web の受信は大きいほど急に遅くなり、1MB くらいが実用の上限（設計書 §10 の未決）。
# 16MiB を超えると Web の受信は全部の封書を黙って読み捨てる。一致は parity/ で見る
MAX_SEND_LENGTH = 1024 * 1024
STATUS_INTERVAL = 0.5     # 進捗表示の間隔（秒）
CAMERA_FAIL_LIMIT = 100   # 続けてこの回数より多く読めなければ、カメラが止まったとみなす
REOPEN_WAIT = 1.0         # カメラを開き直す前に空ける間（秒）
FALLBACK_FILE_NAME = "result.bin"  # 保存できなかったときに保存し直す名前
STOP_KEYS = (ord("q"), 27)  # q と Esc
STOP_HELP = "q か Esc を押すか、窓を閉じると止まる。"

# 送信の速さ。Web の送信画面（frontend/src/send/SendSpeed.ts）と同じ選択肢にする。
# キー: (名前, 並べる数, 切り替えの間隔（ミリ秒）)
SEND_SPEEDS = {
    "1": ("低速", 1, 250),
    "2": ("標準", 4, 200),
    "3": ("高速", 9, 100),
}
GRID_SIZES = [1, 4, 9, 16]                   # 縦横同じ数ずつ並べるので平方数
SEND_INTERVALS = [500, 250, 200, 150, 100, 50]
MORE_KEYS = ("+", ";", "=")  # 日本語キーボードでは + が Shift+; なので ; でも増やす
LESS_KEYS = ("-",)
FASTER_KEY = "f"
SLOWER_KEY = "s"
SEND_KEY_HELP = (
    "送信の窓で: 1 低速 / 2 標準 / 3 高速、+ と - で QR の数、f と s で速く・遅く。"
)


# =============================================================================
# MARK: 受信（下り）

def receive(out_path, cam_index, width, height):
    # カメラで QR を読み、LT 復号してファイルへ書き出す
    cap = _open_camera(cam_index, width, height)
    window = "PhotonRelay receive"
    cv2.namedWindow(window, cv2.WINDOW_NORMAL)
    recv = receiver.Receiver()
    fail = 0
    has_read = False
    last_status = 0.0
    print(STOP_HELP)
    try:
        while not recv.is_done():
            ok, raw_frame = cap.read()
            if not ok:
                fail += 1
                if fail > CAMERA_FAIL_LIMIT:
                    # 最初から読めないなら番号違いなどなので止める（終了コード 1）
                    if not has_read:
                        sys.exit(
                            "カメラからフレームを取得できない。"
                            "他アプリが使用中か、--cam の番号が違う可能性がある。"
                        )
                    # 途中で止まったなら、集めかけ（recv）は残したまま開き直して続ける
                    print()
                    print("カメラが止まった。開き直す…")
                    cap.release()
                    time.sleep(REOPEN_WAIT)
                    cap = _open_camera(cam_index, width, height)
                    fail = 0
                # 読めないあいだも窓のイベントを回し、q・Esc・× で止められるようにする
                if _is_stopped(window, cv2.waitKey(1) & 0xFF):
                    print()
                    print("中断した。")
                    return
                continue
            fail = 0
            has_read = True
            gray = cv2.cvtColor(raw_frame, cv2.COLOR_BGR2GRAY)
            found = qrio.decode_all(gray)
            for raw in found:
                if recv.feed(raw):
                    break
            _show_preview(window, raw_frame, recv, len(found))
            if _is_stopped(window, cv2.waitKey(1) & 0xFF):
                print()
                print("中断した。")
                return
            now = time.monotonic()
            if now - last_status >= STATUS_INTERVAL:
                print("\r" + recv.status_text() + "    ", end="", flush=True)
                last_status = now
    finally:
        cap.release()
        cv2.destroyAllWindows()
    print()
    _save(recv, out_path)


def _show_preview(window, raw_frame, recv, found):
    # 狙いを合わせるためのプレビュー。putText は日本語を描けないので英数字だけ載せる
    if recv.decoder is not None:
        text = f"QR {found}  {recv.unique_count()}/{recv.need()}"
    else:
        text = f"QR {found}  waiting"
    color = (0, 200, 0) if found else (0, 0, 255)
    cv2.putText(raw_frame, text, (16, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, color, 3)
    cv2.imshow(window, raw_frame)


def _save(recv, out_path):
    # 復元データを保存する。名前は --out、無ければ封筒の名前（安全化・上書きしない）。
    # 受信には数分かかることがあるので、保存できなくても復元したデータを捨てない
    name, data = recv.result()
    path = out_path or envelope.to_unique_path(envelope.to_safe_file_name(name))
    if not _write(path, data):
        path = _save_elsewhere(data)
        if path is None:
            print("保存できなかった。")
            return
    elapsed = recv.elapsed()
    print(f"復元完了 {len(data)} B → {path}")
    if name:
        print(f"送信側のファイル名: {name}")
    if elapsed > 0:
        print(
            f"{elapsed:.1f}s・平均 {receiver.to_rate_text(len(data) / elapsed)}"
            f"（{recv.unique_count()}枚 = K×{recv.unique_count() / recv.decoder.k:.2f}）"
        )
    print(f"sha256 {session.to_sha256(data)}")


def _write(path, data):
    # path に書き出す。書けなければ理由を短く出して False を返す
    try:
        with open(path, "wb") as out:
            out.write(data)
        return True
    except OSError as e:
        print(f"保存できない（{e.strerror or e}）: {path}")
        return False


def _save_elsewhere(data):
    # 既定の名前で書けそうな場所に保存し直す。どこも駄目なら保存先を聞き直す。
    # 保存したパスを返す。入力が閉じていて聞けなければ None
    for path in _to_fallback_paths():
        print(f"{path} に保存し直す。")
        if _write(path, data):
            return path
    while True:
        try:
            answer = input("保存先を入力する（Ctrl+C で諦める）: ").strip().strip('"')
        except EOFError:
            return None
        if not answer:
            continue
        path = answer
        if os.path.isdir(path):
            path = envelope.to_unique_path(os.path.join(path, FALLBACK_FILE_NAME))
        if _write(path, data):
            return path


def _to_fallback_paths():
    # 保存し直す先の候補。カレント、次に一時フォルダ（上書きしない名前にする）
    dirs = [os.getcwd(), tempfile.gettempdir()]
    return [envelope.to_unique_path(os.path.join(d, FALLBACK_FILE_NAME)) for d in dirs]


# =============================================================================
# MARK: 送信（上り）

def send(in_path, fps, grid, ecc, box_size, full, name):
    # ファイルを封筒に入れて LT 符号化し、画面に QR をループ表示する。
    # 送っているあいだも、キーで並べる数と切り替えの間隔を変えられる。
    # 噴水符号なので、途中で変えても受信側はそのまま集め続けられる
    with open(in_path, "rb") as f:
        data = f.read()
    # 大きすぎると Web の受信が固まるか読み捨てるので、窓を開く前に止める（終了コード 1）
    if len(data) > MAX_SEND_LENGTH:
        sys.exit(f"送れない: ファイルが大きすぎる（{len(data)} B。上限は {MAX_SEND_LENGTH} B）。")
    send_name = os.path.basename(in_path) if name is None else name
    session_id = session.create_session_id()
    encoder = fountain.Encoder(envelope.wrap(send_name, data), DEFAULT_SEND_BLOCK)
    need = fountain.estimate_need(encoder.k)
    print(f"送信 {len(data)} B（{send_name}）/ K={encoder.k} / 目安 {need}枚")
    print(f"sha256 {session.to_sha256(data)}")
    print("この sha256 を受信側と目視照合する。")
    print(SEND_KEY_HELP)
    print(STOP_HELP)
    window = "PhotonRelay send"
    cv2.namedWindow(window, cv2.WINDOW_NORMAL)
    if full:
        cv2.setWindowProperty(window, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
    interval = 1000.0 / fps
    _print_send_setting(grid, interval, need)
    seed = 0
    next_t = time.monotonic()
    try:
        while True:
            wires = []
            for _ in range(grid):
                packet = frame.Packet(
                    frame.FILE_DATA_TYPE,
                    session_id,
                    seed,
                    encoder.k,
                    encoder.total_len,
                    encoder.symbol(seed),
                )
                wires.append(frame.encode(packet))
                seed += 1
            sheet = qrio.encode_grid(wires, ecc=ecc, box_size=box_size)
            cv2.imshow(window, np.array(sheet))
            # 描画にかかった時間を差し引いて、設定の間隔に近づける
            next_t += interval / 1000
            wait_ms = max(1, int((next_t - time.monotonic()) * 1000))
            if wait_ms <= 1:
                next_t = time.monotonic()
            key = cv2.waitKey(wait_ms) & 0xFF
            if _is_stopped(window, key):
                break
            changed = to_send_setting(grid, interval, chr(key))
            if changed != (grid, interval):
                grid, interval = changed
                _print_send_setting(grid, interval, need)
    finally:
        cv2.destroyAllWindows()


def to_send_setting(grid, interval, key):
    # 押したキーで、並べる数と切り替えの間隔（ミリ秒）を変える。関係ないキーならそのまま
    if key in SEND_SPEEDS:
        _, speed_grid, speed_interval = SEND_SPEEDS[key]
        return speed_grid, speed_interval
    if key in MORE_KEYS:
        return _to_next_grid(grid, 1), interval
    if key in LESS_KEYS:
        return _to_next_grid(grid, -1), interval
    if key == FASTER_KEY:
        shorter = [v for v in SEND_INTERVALS if v < interval]
        return grid, max(shorter, default=interval)
    if key == SLOWER_KEY:
        longer = [v for v in SEND_INTERVALS if v > interval]
        return grid, min(longer, default=interval)
    return grid, interval


def _to_next_grid(grid, step):
    # GRID_SIZES の中で、grid の隣の数。端ならそのまま
    i = GRID_SIZES.index(grid) + step
    return GRID_SIZES[min(max(i, 0), len(GRID_SIZES) - 1)]


def _print_send_setting(grid, interval, need):
    side = int(grid ** 0.5)
    seconds = need / grid * interval / 1000
    print(f"QR {side}×{side}・{interval:.0f}ms ごと（復元の目安 約 {seconds:.1f}s）")


# =============================================================================
# MARK: 補助

def _is_stopped(window, key):
    # q か Esc を押したか、窓を × で閉じたら止める
    if key in STOP_KEYS:
        return True
    return cv2.getWindowProperty(window, cv2.WND_PROP_VISIBLE) < 1


def _open_camera(cam_index, width, height):
    # 既定(MSMF)。解像度と連続オートフォーカスを要求（best-effort）
    cap = cv2.VideoCapture(cam_index)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
    cap.set(cv2.CAP_PROP_AUTOFOCUS, 1)
    return cap


def _to_resolution(text):
    # "1920x1080" を (幅, 高さ) にする
    try:
        w, h = text.lower().split("x")
        return int(w), int(h)
    except ValueError:
        raise argparse.ArgumentTypeError("解像度は 1920x1080 の形で指定する")


# =============================================================================
# MARK: 起動

def main():
    # Windows のコンソールは cp932 のことが多い。出せない文字で落ちず「?」に置き換える
    sys.stdout.reconfigure(errors="replace")
    parser = argparse.ArgumentParser(description="PhotonRelay 光学クライアント")
    sub = parser.add_subparsers(dest="mode", required=True)

    p_recv = sub.add_parser("receive", help="カメラで受けて LT 復号")
    p_recv.add_argument("--out", default=None, help="保存先（省略時は送信側のファイル名）")
    p_recv.add_argument("--cam", type=int, default=0)
    p_recv.add_argument("--res", type=_to_resolution, default=(1920, 1080),
                        help="カメラ解像度（例 1920x1080）")

    p_send = sub.add_parser("send", help="画面 QR で送る")
    p_send.add_argument("--in", dest="in_path", required=True)
    p_send.add_argument("--fps", type=float, default=10.0,
                        help="1秒に切り替える回数（送っているあいだに f / s でも変えられる）")
    p_send.add_argument("--grid", type=int, choices=[1, 4, 9, 16], default=1,
                        help="1画面に並べる QR の数（送っているあいだに + / - でも変えられる）")
    p_send.add_argument("--ecc", choices=[e.name for e in qrio.Ecc], default="M",
                        help="誤り訂正（L疎〜H頑健）")
    p_send.add_argument("--px", type=int, default=6, help="QR 1モジュールの画素数")
    p_send.add_argument("--full", action="store_true", help="全画面で表示")
    p_send.add_argument("--name", default=None,
                        help="受信側に伝えるファイル名（省略時は入力のファイル名）")

    args = parser.parse_args()
    # Ctrl+C でも、Python のエラー表示を出さずに止める
    try:
        _run(args)
    except KeyboardInterrupt:
        print()
        print("中断した。")


def _run(args):
    if args.mode == "receive":
        receive(args.out, args.cam, *args.res)
    else:
        send(
            args.in_path,
            args.fps,
            args.grid,
            qrio.Ecc[args.ecc],
            args.px,
            args.full,
            args.name,
        )
