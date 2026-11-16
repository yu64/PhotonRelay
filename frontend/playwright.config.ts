import { defineConfig, devices } from "@playwright/test";

// E2E は Vite dev（localhost=セキュアコンテキスト）に対して実行する。
export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  fullyParallel: false,
  webServer: {
    command: "npm run dev",
    url: "https://localhost:5173",
    reuseExistingServer: true,
    ignoreHTTPSErrors: true,
    timeout: 60000,
  },
  use: {
    baseURL: "https://localhost:5173",
    ignoreHTTPSErrors: true,
    launchOptions: {
      args: ["--use-fake-ui-for-media-stream"],
    },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
});
