import { defineConfig } from "vitest/config";

// photon-qr の単体テスト（QR の読み書き）。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
