import * as path from "node:path";
import * as url from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

const here = path.dirname(url.fileURLToPath(import.meta.url));

// PhotonRelay の Web アプリ。src/routes のファイル構成がそのまま画面の階層になる。
// 静的に置いて開けるよう、相対パスで出力する。
export default defineConfig({
  base: "./",
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { "@": path.join(here, "src") },
  },
  // 同じ LAN のスマホからも開けるようにする。
  // カメラは https か localhost でしか使えない（設計書 §13）。
  server: { host: true, port: 5181, strictPort: true },
});
