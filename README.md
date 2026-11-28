# PhotonRelay

ディスプレイ（出力）とカメラ（入力）だけの**光学チャネル**でエアギャップを越え、
ネットのある端末間は **WebRTC の P2P** で速く運ぶ、2系統のファイル転送。詳細は
[設計書](docs/design.html) を参照。

モノレポ構成。ツールは proto（`.prototools` に node / uv を固定）。

## 構成

```
photon-relay/
├─ package.json / pyproject.toml   ルート（npm workspace / uv workspace）
├─ photon/     2次元コードで運ぶ部品（"photon" は下の3つをまとめたもの）
│  ├─ photon-core/    形式の型・封筒・データ形式・LT（Python と同一仕様）・封書, tests/
│  ├─ photon-react/   useSender / useReader / on, tests/
│  └─ photon-qr/      QrCodeFormat（qrcode-generator / zxing-wasm）, tests/
├─ frontend/   Webアプリ（Vite＋React）
├─ client/     Python 光学クライアント＋共有コーデック
│  ├─ photonrelay/   frame / fountain / qrio / session / optical
│  ├─ client.py（uv 入口）, iso/（stage-0 / stage-1）
│  └─ tests/   pytest
├─ parity/     TS↔Python のバイト一致のテストと、その基準の値（vectors.json と gen_vectors.py）
└─ docs/       design.html, bootstrap.md
```

## 使い方

Webアプリは次で開ける（http://localhost:5181）:

```
npm install
npm run frontend
```

光学クライアント（uv で環境を汚さず実行。隔離PCは投入済み依存で `python relay.py …`）:

```
uv run client/client.py receive --out result.bin
uv run client/client.py send --in file.bin --block 96
```

## 開発・テスト

photon（TypeScript）:

```
npm run typecheck    # photon の全パッケージ
npm run lint         # ESLint（package.json に無い import・相対パスの import を禁止）
npm test             # Vitest（photon-core の単体、parity、photon-qr の読み戻し、photon-react の hook）
npm run mutation     # Stryker（photon-core の実装の全ファイルのミューテーション）
```

parity（TS↔Python のバイト一致）の基準の値は、形式を変えたときだけ Python で作り直す:

```
npm run gen:vectors                      # parity/vectors.json
uv run --package photonrelay-parity pytest parity   # Python 側の parity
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
