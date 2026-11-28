import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { defineConfig } from "vitest/config";

// ミューテーション（Stryker）のときだけ使う設定。photon-core のテストに加えて、
// Python とのパリティテスト（parity/）も動かし、壊した変種を見つけさせる。
// Stryker は photon-core を .stryker-tmp/ の中に写して壊すので、ここの here はその写しを指す。
// parity/ のテストは photon-core をパッケージ名から読み、そのままだと写す前の本物を読んでしまう。
// なので photon-core を、この写しに向け直す。
const here = path.dirname(url.fileURLToPath(import.meta.url));
const parityDir = path.join(findRepoRoot(here), "parity");

export default defineConfig({
  resolve: {
    alias: [{ find: /^photon-core(?=\/|$)/, replacement: here }],
  },
  ssr: {
    resolve: {
      conditions: ["photon-test"],
    },
  },
  test: {
    environment: "node",
    include: [
      "tests/**/*.test.ts",
      `${path.relative(here, parityDir).replaceAll("\\", "/")}/*.test.ts`,
    ],
  },
});

// parity/ を持つフォルダまで上にたどる（写しの場所は Stryker が決めるので、決め打ちにしない）。
function findRepoRoot(start: string): string
{
  for(let dir = start; ; dir = path.dirname(dir))
  {
    if(fs.existsSync(path.join(dir, "parity", "package.json")))
    {
      return dir;
    }
    if(path.dirname(dir) === dir)
    {
      throw new Error("parity/ が見つからない");
    }
  }
}
