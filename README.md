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
├─ frontend/   Webアプリ（mock/ をもとに作り直し中。まだ空）
├─ mock/       画面のモック（React＋Vite。全画面のスクリーンショットを撮る）
├─ client/     Python 光学クライアント＋共有コーデック
│  ├─ photonrelay/   frame / fountain / qrio / session / optical
│  ├─ client.py（uv 入口）, iso/（stage-0 / stage-1）
│  └─ tests/   pytest
├─ fixtures/   parity 用ベクタ（gen_vectors.py が生成）
└─ docs/       design.html, bootstrap.md
```

## 使い方

Webアプリは作り直し中。画面のモックは次で開ける（http://localhost:5180）:

```
npm install
npm run mock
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
npm test             # Vitest（photon-core の単体＋parity、photon-qr の読み戻し、photon-react の hook）
npm run mutation     # Stryker（LT・封書・Base64・CRC-32・封筒・データ形式のミューテーション）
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
