import { defineConfig } from "vitest/config";

// photon-p2p の単体テスト（P2P で送る決まり）。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
