// photon の各パッケージと frontend が、自分の package.json に書いたものだけを import しているかを見る。
// npm workspaces は node_modules をルートにまとめるので、書いていないものでも import できてしまう。それをここで止める。
// あわせて、書式を @stylistic で見る。`eslint photon --fix` で整形できる（Prettier は使わない）。
import tseslint from "typescript-eslint";
import importX from "eslint-plugin-import-x";
import stylistic from "@stylistic/eslint-plugin";
import local from "eslint-rules";

export default [
  {
    // TanStack Router が作るファイル。
    ignores: ["frontend/src/routeTree.gen.ts"],
  },
  {
    files: [
      "photon/**/*.ts",
      "frontend/src/**/*.{ts,tsx}",
      "frontend/tests/**/*.ts",
      "frontend/vite.config.ts",
      "frontend/vitest.config.ts",
      "frontend/e2e/**/*.ts",
      "frontend/playwright.config.ts",
      "parity/**/*.ts",
    ],
    languageOptions: { parser: tseslint.parser },
    plugins: { "import-x": importX, "@stylistic": stylistic, local },
    rules: {
      // いちばん近い package.json の dependencies / devDependencies / peerDependencies に無いものは import しない。
      "import-x/no-extraneous-dependencies": ["error", { peerDependencies: true }],
      // 相対パスで import しない。photon はパッケージ名から、frontend は @/ から書く。
      // 文字列の中なので、点は "\\." と書く（"\." だと任意の1文字になり、"@/" まで止める）。
      "no-restricted-imports": ["error", {
        patterns: [{ regex: "^\\.{1,2}(/|$)", message: "相対パスではなく、パッケージ名か @/ から import する。" }],
      }],

      // =======================================================================
      // MARK: 書式（yu64 スタイルガイド）

      // 字下げはスペース2つ。
      "@stylistic/indent": ["error", 2],
      "@stylistic/indent-binary-ops": ["error", 2],
      "@stylistic/no-tabs": "error",
      // 波括弧は Allman。ラムダの `{` は `=>` と同じ行に置く。
      // @stylistic/brace-style にはラムダを外す設定が無いので、それを包んだ eslint-rules/braceStyle.js で見る。
      "local/brace-style": ["error", "allman"],
      // `if(` のように、制御文のキーワードの後に空白を入れない。
      "@stylistic/keyword-spacing": ["error", {
        before: true,
        after: true,
        overrides: {
          if: { after: false },
          for: { after: false },
          while: { after: false },
          switch: { after: false },
          catch: { after: false },
        },
      }],
      "@stylistic/space-before-function-paren": ["error", { anonymous: "never", named: "never", asyncArrow: "always", catch: "never" }],
      // 文末の `;`。interface・型リテラルのメンバーの終わりも `;`。
      "@stylistic/semi": ["error", "always"],
      "@stylistic/member-delimiter-style": ["error", {
        multiline: { delimiter: "semi", requireLast: true },
        singleline: { delimiter: "semi", requireLast: false },
      }],
      // 三項演算子が複数行なら、条件・真・偽をそれぞれの行に分ける。
      "@stylistic/multiline-ternary": ["error", "always-multiline"],
      // 引数などは、全部1行にするか、1行に1つずつ並べて閉じかっこを単独の行に置く。
      "@stylistic/list-style": ["error", {
        singleLine: { spacing: "never" },
        overrides: { "{}": { singleLine: { spacing: "always" } } },
      }],
      // 空行は続けて2行まで。
      "@stylistic/no-multiple-empty-lines": ["error", { max: 2, maxBOF: 0, maxEOF: 0 }],
      // メソッドの間は空行を入れる（1行のフィールドどうしは詰めてよい）。
      "@stylistic/lines-between-class-members": ["error", "always", { exceptAfterSingleLine: true }],
      // `//` の後には空白を1つ入れる。
      "@stylistic/spaced-comment": ["error", "always"],
      // 文字列は二重引用符。`"` を含む文字列は、テンプレートリテラルで書いてよい。
      "@stylistic/quotes": ["error", "double", { avoidEscape: true, allowTemplateLiterals: "avoidEscape" }],
      // 100文字を超えたら改行する。自動では分けないので warn にとどめる。
      "@stylistic/max-len": ["warn", { code: 100 }],

      // =======================================================================
      // MARK: 書式（今の photon の書き方に合わせたもの）

      // 複数行の配列・オブジェクトには末尾の `,` を付ける。引数と型引数には付けない。
      "@stylistic/comma-dangle": ["error", {
        arrays: "always-multiline",
        objects: "always-multiline",
        imports: "always-multiline",
        exports: "always-multiline",
        enums: "always-multiline",
        tuples: "always-multiline",
        functions: "never",
        generics: "never",
      }],
      // 行を分けるときは、演算子を次の行の頭に置く。
      "@stylistic/operator-linebreak": ["error", "before"],
      "@stylistic/dot-location": ["error", "property"],
      "@stylistic/arrow-parens": ["error", "always"],
      "@stylistic/arrow-spacing": "error",
      "@stylistic/block-spacing": "error",
      "@stylistic/comma-spacing": "error",
      "@stylistic/comma-style": "error",
      "@stylistic/computed-property-spacing": "error",
      "@stylistic/eol-last": "error",
      "@stylistic/function-call-spacing": "error",
      "@stylistic/key-spacing": "error",
      "@stylistic/max-statements-per-line": "error",
      "@stylistic/new-parens": "error",
      "@stylistic/no-extra-semi": "error",
      "@stylistic/no-floating-decimal": "error",
      "@stylistic/no-multi-spaces": "error",
      "@stylistic/no-trailing-spaces": "error",
      "@stylistic/no-whitespace-before-property": "error",
      "@stylistic/quote-props": ["error", "as-needed"],
      "@stylistic/rest-spread-spacing": "error",
      "@stylistic/semi-spacing": "error",
      "@stylistic/space-before-blocks": "error",
      "@stylistic/space-in-parens": "error",
      "@stylistic/space-infix-ops": "error",
      "@stylistic/space-unary-ops": "error",
      "@stylistic/template-curly-spacing": "error",
      "@stylistic/type-annotation-spacing": "error",
      "@stylistic/type-generic-spacing": "error",
    },
  },
];
