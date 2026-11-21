// リポジトリの中だけで使う ESLint のルールをまとめたプラグイン。
import { braceStyle } from "eslint-rules/braceStyle";

export default {
  meta: { name: "eslint-rules" },
  rules: {
    "brace-style": braceStyle,
  },
};
