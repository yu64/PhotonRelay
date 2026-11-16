import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

// UI モック。src/routes のファイル構成がそのまま画面の階層になる（TanStack Router）。
// GitHub Pages のサブパスでも動くよう、相対パスで出力する。
export default defineConfig({
  base: "./",
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  // 同じ LAN のスマホや別PCからも見られるようにする。
  server: { host: true, port: 5180, strictPort: true },
});
