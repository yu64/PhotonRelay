import { defineConfig } from "vitest/config";

// photon-react の単体テスト（useSender・useReader）。
// 2次元コードは偽物に置き換える。
export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.ts"],
  },
});
