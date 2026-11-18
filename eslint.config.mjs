// photon の各パッケージが、自分の package.json に書いたものだけを import しているかを見る。
// npm workspaces は node_modules をルートにまとめるので、書いていないものでも import できてしまう。それをここで止める。
import tseslint from "typescript-eslint";
import importX from "eslint-plugin-import-x";

export default [
  {
    files: ["photon/**/*.ts"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "import-x": importX },
    rules: {
      // いちばん近い package.json の dependencies / devDependencies / peerDependencies に無いものは import しない。
      "import-x/no-extraneous-dependencies": ["error", { peerDependencies: true }],
      // 相対パスで import しない。パッケージ名から書く。
      "no-restricted-imports": ["error", {
        patterns: [{ regex: "^\.{1,2}(/|$)", message: "相対パスではなく、パッケージ名から import する。" }],
      }],
    },
  },
];
