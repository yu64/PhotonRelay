# ブートストラップ手順（stage-0 → stage-1）

設計書 §8 / テスト T3。鶏と卵を断つため、隔離PCに**キーボード手打ちの stage-0 だけ**を
入れ、以降は光学で stage-1（photonrelay ＋ relay.py）を投下する。stage-0 が受信から
base64 decode・unzip・sha256 表示までを一括で行い、照合して stage-1 を起動するまでをまとめる。

下り投下は LT を使わず **simple ループ（`index|total|payload`）**。送信側は PoC の
送信ページ（[optical-poc.html](../optical-poc.html) の送信モード）をそのまま使える。

## 自由PC：バンドルを作って投下

1. stage-1 バンドル（`photonrelay/` ＋ `relay.py`）を zip にまとめ、sha256 を控える。

   ```bash
   python tool/build_bundle.py
   ```

   `dist/s1.zip` と `sha256: …` が出る。この **sha256 を隔離PC側と目視照合**する。

2. PoC 送信ページを、隔離PCのカメラが見られる画面（自由PCのモニタ、またはスマホ）で開き、
   ファイルに `dist/s1.zip` を選んで「▶ ループ開始」。`index|total|payload` の QR が
   ループ表示される。密度で読めない時はチャンク長を下げる。

## 隔離PC：手打ち → 受信・展開 → 照合 → 起動

3. **stage-0 を手打ち**して実行する（[iso/stage0.py](../iso/stage0.py)。全ASCII・約22行。
   **手で打つのはこれ1本だけ**）。プレビュー窓にQRを合わせ、全チャンクがそろうと stage-0 自身が
   base64 decode → unzip（`photonrelay/` と `relay.py` を展開）→ `sha256: …` を表示して終了する。

   ```bash
   python stage0.py
   ```

4. **sha256 照合**。stage-0 が表示した `sha256:` が、自由PCの `build_bundle.py` が出した値と
   一致するか目視する。一致しなければ手打ちか受信の誤りなので、stage-0 を見直すか投下をやり直す。
   **一致するまで stage-1 を起動しない**（未検証コードを実行しないための安全弁）。

5. **stage-1 起動**。以降は手打ち不要で、LT＋適応＋画面QR送信が有効になる。

   ```bash
   python relay.py receive --out result.bin
   ```

   （持ち出しなら `python relay.py send --in <file>`）

## 落とし穴

- **カメラが掴まれている**：ブラウザのカメラ利用ページ（PoC受信など）を閉じてから stage-0 を
  走らせる。`can't grab frame` のスパムはこれが原因のことが多い。
- **QR密度**：隔離PCのカメラが低解像度だと密な QR を落とす。送信ページのチャンク長を下げる。
- **狙い**：stage-0 のプレビュー窓に QR 全体が入り、ピントが合う距離・明るさに。
- **バンドルの大きさ**：`photonrelay` ＋ `relay.py` で約8KB。simple ループなので一度で投下しきる
  まで送信をループさせ続ける。

## 検証状況

stage-0 の全処理（受信ロジック＋末尾の base64 decode → unzip → sha表示）は
カメラ無しで round-trip 済み（sha一致・`photonrelay` import OK・`relay.py` 展開を確認）。
受信ロジックは順不同・重複フレームでも復元一致。光学を含む通し（T3 実機）はこれから。
