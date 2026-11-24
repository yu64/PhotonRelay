"""光学の送受信（カメラ＋画面QR）。設計書 §4, §8, §12。

半二重なので1回の起動で片方向だけを担う。Web アプリと同じ形式でやり取りする。
  receive : カメラで QR を読み（1フレームに複数あれば全部）、LT 復号してファイルへ。
            保存名は送信側が封筒に入れたファイル名（--out で上書き指定）。
  send    : ファイル名を封筒に入れて LT 符号化し、画面に QR（格子で複数枚）をループ表示。
隔離PCの stage-1 も、uv で動かす client も、ここを共通で使う。
"""

import argparse
import os
import sys
import time

import cv2
import numpy as np

from . import envelope, fountain, frame, qrio, receiver, session

# Web 側の EnvelopeFormat.FRAME と同じ。B が違うと Web 側は別の封筒とみなして読まない
DEFAULT_SEND_BLOCK = 256
STATUS_INTERVAL = 0.5     # 進捗表示の間隔（秒）


# =============================================================================
# MARK: 受信（下り）

def receive(out_path, cam_index, width, height):
    # カメラで QR を読み、LT 復号してファイルへ書き出す
    cap = _open_camera(cam_index, width, height)
    window = "PhotonRelay receive"
    cv2.namedWindow(window, cv2.WINDOW_NORMAL)
    recv = receiver.Receiver()
    fail = 0
    last_status = 0.0
    try:
        while not recv.is_done():
            ok, raw_frame = cap.read()
            if not ok:
                fail += 1
                if fail > 100:
                    raise RuntimeError(
                        "カメラからフレームを取得できない。"
                        "他アプリが使用中か、--cam の番号が違う可能性がある"
                    )
                continue
            fail = 0
            gray = cv2.cvtColor(raw_frame, cv2.COLOR_BGR2GRAY)
            found = qrio.decode_all(gray)
            for raw in found:
                if recv.feed(raw):
                    break
            _show_preview(window, raw_frame, recv, len(found))
            if cv2.waitKey(1) & 0xFF == ord("q"):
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
    # 復元データを保存する。名前は --out、無ければ封筒の名前（安全化・上書きしない）
    name, data = recv.result()
    path = out_path or envelope.to_unique_path(envelope.to_safe_file_name(name))
    with open(path, "wb") as out:
        out.write(data)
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


# =============================================================================
# MARK: 送信（上り）

def send(in_path, fps, block_size, grid, ecc, box_size, full, name):
    # ファイルを封筒に入れて LT 符号化し、画面に QR をループ表示する（q で停止）
    with open(in_path, "rb") as f:
        data = f.read()
    send_name = os.path.basename(in_path) if name is None else name
    session_id = session.create_session_id()
    encoder = fountain.Encoder(envelope.wrap(send_name, data), block_size)
    need = fountain.estimate_need(encoder.k)
    print(f"送信 {len(data)} B（{send_name}）/ K={encoder.k} / 目安 {need}枚")
    print(f"QR {grid}枚 × {fps}fps で約 {need / (grid * fps):.1f}s が復元の目安")
    print(f"sha256 {session.to_sha256(data)}")
    print("この sha256 を受信側と目視照合する。q で停止。")
    window = "PhotonRelay send"
    cv2.namedWindow(window, cv2.WINDOW_NORMAL)
    if full:
        cv2.setWindowProperty(window, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
    interval = 1.0 / fps
    seed = 0
    next_t = time.monotonic()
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
        # 描画にかかった時間を差し引いて、設定 fps に近づける
        next_t += interval
        wait_ms = max(1, int((next_t - time.monotonic()) * 1000))
        if wait_ms <= 1:
            next_t = time.monotonic()
        if cv2.waitKey(wait_ms) & 0xFF == ord("q"):
            break
    cv2.destroyAllWindows()


# =============================================================================
# MARK: 補助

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
    # 隔離PCのコンソールは cp932 のことが多い。出せない文字で落ちず「?」に置き換える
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
    p_send.add_argument("--fps", type=float, default=10.0)
    p_send.add_argument("--block", type=int, default=DEFAULT_SEND_BLOCK)
    p_send.add_argument("--grid", type=int, choices=[1, 4, 9, 16], default=1,
                        help="1画面に並べる QR の数")
    p_send.add_argument("--ecc", choices=[e.name for e in qrio.Ecc], default="M",
                        help="誤り訂正（L疎〜H頑健）")
    p_send.add_argument("--px", type=int, default=6, help="QR 1モジュールの画素数")
    p_send.add_argument("--full", action="store_true", help="全画面で表示")
    p_send.add_argument("--name", default=None,
                        help="受信側に伝えるファイル名（省略時は入力のファイル名）")

    args = parser.parse_args()
    if args.mode == "receive":
        receive(args.out, args.cam, *args.res)
    else:
        send(
            args.in_path,
            args.fps,
            args.block,
            args.grid,
            qrio.Ecc[args.ecc],
            args.px,
            args.full,
            args.name,
        )
