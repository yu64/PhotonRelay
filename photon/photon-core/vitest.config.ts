import { defineConfig } from "vitest/config";

// photon-core の単体テスト。Python 版とのパリティは parity/ にある（ミューテーションでは vitest.mutation.config.ts で一緒に動かす）。
// tests/ の中は、package.json の exports で photon-test の条件のときだけ読める。
// テストは node の環境で動くので、ssr の側に条件を足す。
export default defineConfig({
  ssr: {
    resolve: {
      conditions: ["photon-test"],
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
