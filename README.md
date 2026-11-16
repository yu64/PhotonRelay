# PhotonRelay

ディスプレイ（出力）とカメラ（入力）だけの**光学チャネル**でエアギャップを越え、
ネットのある端末間は **WebRTC の P2P** で速く運ぶ、2系統のファイル転送。詳細は
[設計書](docs/design.html) を参照。

モノレポ構成。ツールは proto（`.prototools` に node / uv を固定）。

## 構成

```
photon-relay/
├─ package.json / pyproject.toml   ルート（npm workspace / uv workspace）
├─ frontend/   TS＋Vite 静的Webアプリ（光学アップ/ダウン＋P2P）
│  ├─ src/codec/   frame / fountain(LT) / b64（Python と同一仕様）
│  ├─ src/app.ts, index.html
│  ├─ tests/   Vitest（単体＋parity）
│  └─ e2e/     Playwright（fakeカメラで光学ループバック）
├─ client/     Python 光学クライアント＋共有コーデック
│  ├─ photonrelay/   frame / fountain / qrio / session / optical
│  ├─ client.py（uv 入口）, iso/（stage-0 / stage-1）
│  └─ tests/   pytest
├─ fixtures/   parity 用ベクタ（gen_vectors.py が生成）
└─ docs/       design.html, bootstrap.md, T1.md
```

## 使い方

静的Webアプリ（スマホ・PCのブラウザ。カメラ利用は https:// か localhost が必要）:

```
npm install
npm run dev
```

光学クライアント（uv で環境を汚さず実行。隔離PCは投入済み依存で `python relay.py …`）:

```
uv run client/client.py receive --out result.bin
uv run client/client.py send --in file.bin --block 96
```

## 開発・テスト

フロントエンド（TypeScript）:

```
npm --workspace frontend run typecheck
npm --workspace frontend run test        # Vitest（単体＋parity）
npm --workspace frontend run build       # 静的ビルド（dist/）
npm --workspace frontend run e2e         # Playwright（要: npx playwright install chromium）
npm --workspace frontend run mutation    # Stryker（コーデックのミューテーション）
```

parity（TS↔Python のバイト一致）は、先に Python でベクタを生成する:

```
python client/tool/gen_vectors.py        # fixtures/vectors.json
```

Python クライアント:

```
python -m pip install -e "client[optics,dev]"
cd client && python -m pytest             # 単体
```

Python ミューテーション（cosmic-ray。mutmut は Windows 非対応のため不採用）:

```
cd client
cosmic-ray init cosmic-ray.toml cr.sqlite
cosmic-ray exec cosmic-ray.toml cr.sqlite
cr-report cr.sqlite
```
