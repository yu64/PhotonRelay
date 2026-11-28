import { defineConfig } from "vitest/config";

// TS（photon-core）が Python（photonrelay）とバイト一致するかのテスト。
export default defineConfig({
  test: {
    environment: "node",
    include: ["*.test.ts"],
  },
});
