import { defineConfig, devices } from "@playwright/test";

// UI モックのスクリーンショット撮影。PC 幅とスマホ幅、ライトとダークで撮る。
export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  fullyParallel: true,
  reporter: "line",
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5180",
    reuseExistingServer: true,
    timeout: 60000,
  },
  use: {
    baseURL: "http://localhost:5180",
  },
  projects: [
    {
      name: "pc",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } },
    },
    {
      name: "phone",
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "pc-dark",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 }, colorScheme: "dark" },
    },
  ],
});
