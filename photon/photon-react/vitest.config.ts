import { defineConfig } from "vitest/config";

// photon-react の単体テスト。
// フックを試すので DOM（happy-dom）の上で動かす。
export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.ts"],
  },
});
