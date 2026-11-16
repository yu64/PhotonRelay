/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

// 実機（スマホ）はカメラと crypto.subtle にセキュアコンテキスト＝HTTPS が要るので、
// 開発サーバは自己署名HTTPS＋LAN公開（host）にする。静的ビルド（dist/）は普通に出す。
export default defineConfig({
  plugins: [basicSsl()],
  server: { host: true },
  build: { target: "es2022" },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
