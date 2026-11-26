// LAN のスマホから https で開くための、自分で署名した証明書を .cert/ に作る。
// カメラは https か localhost でしか使えない（設計書 §13）。
// 名前には localhost と、この PC の IPv4 アドレスを全部入れる。
// openssl を使う（Windows なら Git に付いてくるもの）。
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as url from "node:url";

const here = path.dirname(url.fileURLToPath(import.meta.url));
const certDir = path.join(here, "..", ".cert");
fs.mkdirSync(certDir, { recursive: true });

const addresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((info) => info != null && info.family === "IPv4")
  .map((info) => info.address);
const names = ["DNS:localhost", ...addresses.map((address) => `IP:${address}`)];

execFileSync("openssl", [
  "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "365",
  "-subj", "/CN=PhotonRelay dev",
  "-addext", `subjectAltName=${names.join(",")}`,
  "-keyout", path.join(certDir, "key.pem"),
  "-out", path.join(certDir, "cert.pem"),
], { stdio: "inherit" });

console.log(`作った: ${certDir}（${names.join(", ")}）`);
