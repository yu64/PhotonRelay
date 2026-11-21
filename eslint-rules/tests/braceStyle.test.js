import { afterAll, describe, it } from "vitest";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { braceStyle } from "eslint-rules/braceStyle";

// RuleTester が vitest の describe・it でテストを組むようにする。
RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
});

ruleTester.run("brace-style", braceStyle, {
  valid: [
    // ラムダの `{` は `=>` と同じ行。
    { code: "const f = (x) => {\n  return x;\n};", options: ["allman"] },
    { code: "describe(\"a\", () => {\n  it(\"b\", async () => {\n    run();\n  });\n});", options: ["allman"] },
    // 型注釈付きのラムダ。
    { code: "const f = (x: number): number => {\n  return x;\n};", options: ["allman"] },
    // 本体がブロックでないラムダは見ない。
    { code: "const f = (x) =>\n  x + 1;", options: ["allman"] },
    // ラムダ以外は Allman のまま。
    { code: "function f()\n{\n  return 1;\n}", options: ["allman"] },
    { code: "const f = function()\n{\n  return 1;\n};", options: ["allman"] },
    { code: "class A\n{\n  m()\n  {\n    return 1;\n  }\n}", options: ["allman"] },
    { code: "if(a)\n{\n  b();\n}\nelse\n{\n  c();\n}", options: ["allman"] },
    { code: "for(const a of b)\n{\n  c(a);\n}", options: ["allman"] },
    { code: "try\n{\n  a();\n}\ncatch(e)\n{\n  b();\n}\nfinally\n{\n  c();\n}", options: ["allman"] },
    // ラムダの中の if も Allman のまま。
    { code: "const f = () => {\n  if(a)\n  {\n    b();\n  }\n};", options: ["allman"] },
    // 間にコメントがあって直せないときも、同じ行なら指摘しない。
    { code: "const f = () => /* c */ {\n  a();\n};", options: ["allman"] },
  ],
  invalid: [
    // ラムダの `{` を `=>` の行へ上げる。本体と `}` の位置はそのまま。
    {
      code: "const f = (x) =>\n{\n  return x;\n};",
      output: "const f = (x) => {\n  return x;\n};",
      options: ["allman"],
      errors: [{ messageId: "arrowSameLine" }],
    },
    // 入れ子のラムダは、どれも上げる。
    {
      code: "describe(\"a\", () =>\n{\n  it(\"b\", async () =>\n  {\n    run();\n  });\n});",
      output: "describe(\"a\", () => {\n  it(\"b\", async () => {\n    run();\n  });\n});",
      options: ["allman"],
      errors: [{ messageId: "arrowSameLine" }, { messageId: "arrowSameLine" }],
    },
    // 型注釈付きのラムダ。
    {
      code: "const f = (x: number): number =>\n{\n  return x;\n};",
      output: "const f = (x: number): number => {\n  return x;\n};",
      options: ["allman"],
      errors: [{ messageId: "arrowSameLine" }],
    },
    // ラムダは上げ、中の if は Allman に直す。
    {
      code: "const f = () =>\n{\n  if(a) {\n    b();\n  }\n};",
      output: "const f = () => {\n  if(a) \n{\n    b();\n  }\n};",
      options: ["allman"],
      errors: [{ messageId: "arrowSameLine" }, { messageId: "sameLineOpen" }],
    },
    // ラムダ以外は、今までどおり `{` を次の行へ下げる。
    // 残る空白と字下げは、no-trailing-spaces と indent が直す。
    {
      code: "function f() {\n  return 1;\n}",
      output: "function f() \n{\n  return 1;\n}",
      options: ["allman"],
      errors: [{ messageId: "sameLineOpen" }],
    },
    {
      code: "class A {\n  m() {\n    return 1;\n  }\n}",
      output: "class A \n{\n  m() \n{\n    return 1;\n  }\n}",
      options: ["allman"],
      errors: [{ messageId: "sameLineOpen" }, { messageId: "sameLineOpen" }],
    },
    {
      code: "try {\n  a();\n} catch(e) {\n  b();\n}",
      output: "try \n{\n  a();\n}\n catch(e) \n{\n  b();\n}",
      options: ["allman"],
      errors: [
        { messageId: "sameLineOpen" },
        { messageId: "sameLineClose" },
        { messageId: "sameLineOpen" },
      ],
    },
    // ラムダの本体の中身と `}` は、brace-style が見たとおりに直す。
    {
      code: "const f = () => { a();\n  b(); };",
      output: "const f = () => {\n a();\n  b(); \n};",
      options: ["allman"],
      errors: [{ messageId: "blockSameLine" }, { messageId: "singleLineClose" }],
    },
    // 間にコメントがあるときは、指摘だけして直さない。
    {
      code: "const f = () => // c\n{\n  a();\n};",
      output: null,
      options: ["allman"],
      errors: [{ messageId: "arrowSameLine" }],
    },
  ],
});
