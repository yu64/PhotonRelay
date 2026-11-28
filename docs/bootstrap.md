# ブートストラップ手順（stage-0 → stage-1）

設計書 §8 / テスト T3。鶏と卵を断つため、隔離PCに**キーボード手打ちの stage-0 だけ**を
入れ、以降は光学で stage-1（photonrelay ＋ relay.py）を投下する。stage-0 が受信から
base64 decode・sha256 表示・unzip までを一括で行い、stage-1 を起動するまでをまとめる。

下り投下は LT を使わず **simple ループ（`index|total|payload`）**。送信側は Web アプリの
「Python版」→「手順を表示」（`#/python/manual`）を使う。

コマンドの正はその手順の画面（中身は `frontend/src/boot/BootBundle.ts` の `STAGE0_COMMAND`・
`RELAY_COMMANDS`）。ここには書き写さない。使うライブラリの正は `client/iso/relay.py` の先頭の宣言（PEP 723）で、
手順の画面の「必要なもの」はそこから出す。

## 前提

0. 隔離PCで、uv と、手順の画面の「必要なもの」に出るライブラリが使えること。どう用意するかは、使う側に任せる。
   Linux と macOS では zbar も要る。

## 自由PC：手順の画面を開く

1. Web アプリの「Python版」→「手順を表示」を、隔離PCのカメラが見られる画面（自由PCのモニタ、
   またはスマホ）で開く。stage-1 の zip は Web アプリが `client/` から作る
   （`frontend/src/boot/BootBundle.ts`）。同じファイルなら、どこでビルドしても同じ sha256 になる。
   手順3に出る **sha256 を、あとで隔離PC側と目視照合**する。

## 隔離PC：手打ち → 受信・展開 → 照合 → 起動

2. **stage-0 を手打ち**して `boot.py` として保存する（手順の画面の手順1。中身は
   [iso/stage0.py](../client/iso/stage0.py)。全ASCII・14行。**手で打つのはこれ1本だけ**。打つ量を最優先で詰めてある）。

3. stage-0 を手順の画面の手順2のコマンドで実行し、カメラを手順の画面に向けてから「送信を開始」を押す。
   全チャンクがそろうと stage-0 自身が base64 decode → sha256 を表示 → unzip（`photonrelay/` と `relay.py` を展開）して終了する。
   打つ量を減らすため、形式に合わない QR（`番号|総数|中身` でないもの）が視野に入ると落ちる。そのときは視野から外して動かし直す。

4. **sha256 照合**。stage-0 が表示した sha256 が、手順の画面の手順3の値と一致するか目視する。
   一致しなければ手打ちか受信の誤りなので、展開された物を消し、stage-0 を見直すか投下をやり直す。
   **一致するまで stage-1 を起動しない**（未検証コードを実行しないための安全弁）。

5. **stage-1 起動**。手順の画面の手順4のコマンドで relay.py を動かす。
   以降は手打ち不要で、LT＋適応＋画面QR送信が有効になる。

## 落とし穴

- **ライブラリが足りない**：stage-0 のコマンドで使う分だけでは relay.py は動かない（relay.py の宣言のほうが多い）。
- **カメラが掴まれている**：ブラウザのカメラ利用ページを閉じてから stage-0 を走らせる。
  `can't grab frame` のスパムはこれが原因のことが多い。
- **狙い**：stage-0 のプレビュー窓に QR 全体が入り、ピントが合う距離・明るさに。
  読みにくければ手順の画面の「全画面」を使う。
- **バンドルの大きさ**：`photonrelay` ＋ `relay.py` で約16KB（QR 85枚、1周およそ26秒）。
  simple ループなので、そろうまで送信をループさせ続ける。

## 検証状況

stage-0 の全処理（受信ロジック＋末尾の base64 decode → sha表示 → unzip）は
カメラ無しで round-trip 済み（sha一致・`photonrelay` import OK・`relay.py` 展開を確認）。
Web アプリが流す QR は、絵を pyzbar で読み、stage-0 と同じ読み方で戻すと sha 一致することを確認した。
光学を含む通し（T3 実機）はこれから。
