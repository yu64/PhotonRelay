# PhotonRelay

画面に出した QR をカメラで読み取って、ネットにつながらない PC とファイルをやり取りするツール。

ネットにつながる端末どうしなら、P2P（WebRTC）でも送れる。

Web 版：https://yu64.github.io/PhotonRelay/

## 使い方

### Web 版

送る側の端末で「QRで送信」、受ける側の端末で「QRで受信」を開く。

送る側の画面に出る QR を、受ける側のカメラに映すと届く。

P2P は相手を探すのに PeerJS の公開サーバーを使う。ファイルの中身はそこを通らない。

### Python 版

ブラウザを使えない PC 向け。カメラと uv があれば、Web 版と同じように送受信できる。

入れ方と必要なライブラリは、Web 版の「Python版」の画面にある。

```
uv run relay.py receive
uv run relay.py send --in ファイル名
```

## 開発

```
npm install
npm run frontend    # http://localhost:5181
```

スマホのカメラで試すときは https で立てる（証明書を作るのに openssl が要る）。

```
npm --workspace photonrelay-frontend run cert
npm --workspace photonrelay-frontend run dev:https
```

テスト：

```
npm test
npm run e2e         # 初回は先に npx playwright install chromium
cd client && uv run --extra optics --extra dev pytest
```

ほかのコマンドは package.json の scripts にある。

設計は docs/design.html にある。

## ライセンス

[MIT](LICENSE)
