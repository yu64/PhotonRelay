import { defineConfig } from "vitest/config";

// photon-core の単体テストと、Python 版との parity。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
