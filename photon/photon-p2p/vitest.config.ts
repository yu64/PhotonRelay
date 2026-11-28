import { defineConfig } from "vitest/config";

// photon-p2p の単体テスト（P2P で送る決まり）。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // 受け取った断片を手放したかを、GC を動かして確かめるテストがあるため。
    pool: "forks",
    poolOptions: { forks: { execArgv: ["--expose-gc"] } },
  },
});
