import { defineConfig, devices } from "@playwright/test";

// 送信画面と受信画面をつなぐ E2E（e2e/optical.spec.ts）。
// 開発用のサーバー（5181）と重ならないよう、別の番号で http のまま立てる。
// localhost はブラウザから安全な場所とみなされるので、http でもカメラの API が使える。
const PORT = 5182;

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  reporter: "line",
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 860 },
  },
});
