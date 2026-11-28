# PhotonRelay

画面（出力）とカメラ（入力）だけの**光学チャネル（QR）**でエアギャップを越え、
ネットにつながる端末どうしは **WebRTC の P2P** で速く運ぶ、2系統のファイル転送。
詳しくは設計書（`docs/design.html`）を参照。
GitHub の画面では HTML のソースが出る。
公開した Pages の `https://<ユーザー>.github.io/<リポジトリ>/design.html` か、clone した `docs/design.html` をブラウザで開いて読む。

- **Web アプリ**：QR で送る・受ける、P2P で送る・受ける。ブラウザだけで動く。
- **Python 版**：ブラウザを使えない隔離PC向け。uv とカメラがあれば、Web アプリと同じ形式で送受信できる。
  ファイルを持ち込めない端末には、21行のコード（stage-0）を手で打ち、本体を QR で入れる（[手順](docs/bootstrap.md)）。

モノレポ構成。ツールの版は proto で固定する（`.prototools` に node と uv）。

## 構成

```
PhotonRelay/
├─ package.json / pyproject.toml   ルート（npm workspaces / uv workspace）
├─ photon/        QR と P2P で運ぶ部品（"photon" は下の4つをまとめたもの）
│  ├─ photon-core/    形式の型・封筒・データ形式・LT（Python と同じ仕様）・封書
│  ├─ photon-react/   useSender / useReader / on
│  ├─ photon-qr/      QrCodeFormat（qrcode-generator / zxing-wasm）
│  └─ photon-p2p/     WebRTC（PeerJS）でのつなぎ方と送り方
├─ frontend/      Web アプリ（Vite＋React＋TanStack Router）
│  ├─ src/            画面（QRで送信・QRで受信・P2Pで転送・Python版）
│  ├─ tests/          Vitest
│  └─ e2e/            Playwright（偽のカメラで QR を流す）
├─ client/        Python 版（uv workspace のメンバー）
│  ├─ photonrelay/    封書・LT・QR・光学の送受信
│  ├─ iso/            隔離PC用：stage0.py（手で打つ）と relay.py（stage-1 の入口）
│  ├─ client.py       普通の PC で uv から動かす入口
│  └─ tests/          pytest
├─ parity/        TS と Python のバイト一致のテスト（npm と uv の両方のワークスペース）
│  ├─ gen_vectors.py → vectors.json   基準の値（Python が作る）
│  └─ parity.test.ts / test_parity.py
├─ eslint-rules/  自作の ESLint ルール（Allman の波括弧）
├─ docs/          design.html（設計書）、bootstrap.md（stage-0 の手順）
└─ .github/       GitHub Pages に公開するワークフロー
```

## 使い方

### Web アプリ

```
npm install
npm run frontend                 # http://localhost:5181
```

同じ LAN のスマホから開くときは https にする（カメラは https か localhost でしか使えない）。
自分で署名した証明書を作ってから、https で立てる。
証明書は openssl で作るので、openssl に PATH が通っている必要がある
（Windows なら Git for Windows に付いてくる。`C:\Program Files\Git\usr\bin` を PATH に足す）:

```
npm --workspace photonrelay-frontend run cert
npm --workspace photonrelay-frontend run dev:https   # https://<PC の IP>:5181
```

公開するときは、GitHub の Actions で「GitHub Pages に公開」を手で動かす
（先に Settings → Pages の Source を「GitHub Actions」にする）。
設計書（`docs/design.html`）も一緒に `design.html` として公開する。

P2P は、相手を探すのに PeerJS の公開の仲介サーバー（`0.peerjs.com`）を使う。
そこを通るのは、名乗った ID と、つなぐための情報（端末の IP アドレスを含む）だけで、ファイルの中身は通らない。
中身は WebRTC で端末どうしが直接運ぶ。直接つながらないときは PeerJS の TURN サーバーが中継するが、暗号化されたまま通る。
使うサーバーと、自分の PeerServer への替え方は設計書 §11。

### Python 版

普通の PC では uv が一時の環境にライブラリを入れて動かす（グローバルの Python を汚さない）:

```
uv run client/client.py receive                       # 送信側のファイル名で保存
uv run client/client.py send --in file.bin            # 送信中に 1/2/3・+/-・f/s で速さと枚数を変える
```

隔離PCでは、Web アプリの「Python版」から zip を持ち込むか、stage-0 で QR から入れて、
`uv run relay.py …` で動かす。前提として要るライブラリは `client/iso/relay.py` の先頭の宣言にあり、
手順の画面にも出る（それをどう用意するかは、使う側に任せる）。
コマンドは Web アプリの「Python版」→「手順を表示」に出る（手順は docs/bootstrap.md）。
q か Esc を押すか、窓を閉じると止まる。
送れる大きさには Web の送信と同じ上限があり、超えると送らずに止まる（設計書 §10）。
受信の途中でカメラが止まったら、集めかけを残したまま開き直して続きから集める（設計書 §13）。

Linux と macOS では、別に zbar が要る（`apt install libzbar0` / `brew install zbar`）。

## 開発・テスト

TypeScript（photon・frontend・parity）。
E2E のブラウザは npm install では入らないので、`npm run e2e` の前に一度だけ入れる
（Linux では OS のライブラリも要るので、最後に `--with-deps` を付ける）:

```
npm --workspace photonrelay-frontend exec -- playwright install chromium   # E2E のブラウザ（最初に一度）
npm run typecheck    # 型チェック
npm run lint         # ESLint（書式、package.json に無い import と相対パスの import を禁止）
npm test             # Vitest（photon の各パッケージ、frontend、parity、eslint-rules）
npm run e2e          # Playwright（送信→受信、Python版の手順→stage-0。後者は uv が要る）
npm run mutation     # Stryker（photon-core。parity/ のテストも一緒に動かす）
```

Python:

```
cd client
uv run --package photonrelay --extra optics --extra dev pytest          # 単体
cd ..
uv run --package photonrelay-parity pytest parity                       # パリティ
```

パリティの基準の値（`parity/vectors.json`）は、LT・封書・封筒の形式を変えたときだけ作り直す。
変えていないのに作り直すと、壊れていても基準の側が変わってテストが通ってしまう:

```
npm run gen:vectors
```

Python のミューテーション（cosmic-ray。mutmut は Windows で動かないので使わない）。
対象の部品・当てるテスト・時間切れの秒数は `client/tool/mutation.py` にある。
作業ツリーは書き換えず、一時フォルダの写しの中で部品ごとに同時に流す:

```
npm run mutation:py                            # 全部の部品
npm run mutation:py -- --only base45,session   # 一部の部品だけ
```

## ライセンス

[MIT](LICENSE)
