// 波括弧の置き場所を見るルール。
// @stylistic/brace-style をそのまま動かし、ラムダ（アロー関数）の本体の `{` だけは `=>` と同じ行に置かせる。
// brace-style にはラムダを外す設定が無いので、ラムダの `{` についての指摘だけを捨てて、代わりにこのルールが見る。
import stylistic from "@stylistic/eslint-plugin";

const baseRule = stylistic.rules["brace-style"];

export const braceStyle = {
  meta: {
    ...baseRule.meta,
    docs: { description: "波括弧は brace-style に従い、ラムダの本体の `{` だけは `=>` と同じ行に置く。" },
    messages: {
      ...baseRule.meta.messages,
      arrowSameLine: "ラムダの本体の `{` は `=>` と同じ行に置く。",
    },
  },
  create(context)
  {
    const sourceCode = context.sourceCode;
    const baseListeners = baseRule.create(createFilteredContext(context));

    return {
      ...baseListeners,
      ArrowFunctionExpression(node)
      {
        if(node.body.type !== "BlockStatement") return;

        const openingCurly = sourceCode.getFirstToken(node.body);
        const arrow = sourceCode.getTokenBefore(openingCurly);
        if(arrow.loc.end.line === openingCurly.loc.start.line) return;

        context.report({
          node: openingCurly,
          messageId: "arrowSameLine",
          // 間にコメントがあるときは、どこへ移すか決められないので直さない。
          fix: (
            sourceCode.commentsExistBetween(arrow, openingCurly)
              ? null
              : (fixer) => fixer.replaceTextRange([arrow.range[1], openingCurly.range[0]], " ")
          ),
        });
      },
    };
  },
};

/** brace-style に渡す context。ラムダの本体の `{` を次の行へ移させる指摘だけを捨てる。 */
function createFilteredContext(context)
{
  const sourceCode = context.sourceCode;
  const report = (descriptor) => {
    const isArrowBody = isArrowBodyOpeningCurly(sourceCode, descriptor.node);
    if(descriptor.messageId === "sameLineOpen" && isArrowBody) return;
    context.report(descriptor);
  };

  // context は凍っていることがあるので、空のオブジェクトを包んで中身を context から引く。
  return new Proxy({}, {
    get(_target, key)
    {
      if(key === "report") return report;
      const value = Reflect.get(context, key, context);
      return (typeof value === "function" ? value.bind(context) : value);
    },
  });
}

/** token がラムダの本体の `{` か。 */
function isArrowBodyOpeningCurly(sourceCode, token)
{
  const node = sourceCode.getNodeByRangeIndex(token.range[0]);
  if(node == null || node.type !== "BlockStatement") return false;
  if(node.range[0] !== token.range[0]) return false;
  return (node.parent.type === "ArrowFunctionExpression" && node.parent.body === node);
}
