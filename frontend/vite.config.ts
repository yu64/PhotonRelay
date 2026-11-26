import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

const here = path.dirname(url.fileURLToPath(import.meta.url));

// PhotonRelay の Web アプリ。src/routes のファイル構成がそのまま画面の階層になる。
// 静的に置いて開けるよう、相対パスで出力する。
// --mode https（npm run dev:https）なら、.cert/ の証明書で https にする。
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    // @client は Python 版（client/）。stage-1 の本体を作るのに、そのファイルを読む（boot/BootBundle.ts）。
    alias: { "@": path.join(here, "src"), "@client": path.join(here, "..", "client") },
  },
  // 同じ LAN のスマホからも開けるようにする。
  // カメラは https か localhost でしか使えないので、スマホからは https で開く（設計書 §13）。
  server: {
    host: true,
    port: 5181,
    strictPort: true,
    https: (mode === "https" ? readCert() : undefined),
  },
}));

// npm run cert で作った証明書。無ければ作り方を出して止める。
function readCert(): { key: Buffer; cert: Buffer }
{
  const certDir = path.join(here, ".cert");
  const keyPath = path.join(certDir, "key.pem");
  const certPath = path.join(certDir, "cert.pem");
  if(!fs.existsSync(keyPath) || !fs.existsSync(certPath))
  {
    throw new Error("証明書が無い。先に npm run cert --workspace photonrelay-frontend で作る");
  }
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
}
