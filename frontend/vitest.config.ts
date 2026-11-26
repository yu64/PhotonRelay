import * as path from "node:path";
import * as url from "node:url";
import { defineConfig } from "vitest/config";

const here = path.dirname(url.fileURLToPath(import.meta.url));

// Web アプリの単体テスト（アプリの都合で決まる封筒など）。
// photon は PeerJS なども読み込むので、ブラウザに近い DOM（happy-dom）の上で動かす。
export default defineConfig({
  resolve: {
    alias: { "@": path.join(here, "src") },
  },
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.ts"],
  },
});
