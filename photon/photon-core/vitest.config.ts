import { defineConfig } from "vitest/config";

// photon-core のテスト。いまはコーデック（frame / fountain / b64 / envelope）だけを確かめる。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
