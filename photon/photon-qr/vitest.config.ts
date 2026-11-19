import { defineConfig } from "vitest/config";

// photon-qr の単体テスト。zxing-wasm の wasm は data URL にして読ませる。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
