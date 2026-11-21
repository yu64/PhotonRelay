import { defineConfig } from "vitest/config";

// ルールごとの RuleTester のテスト。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
  },
});
