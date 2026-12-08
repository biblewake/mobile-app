// ESLint rule: no hard-coded user-facing text in JSX (D-009, BW-G1-03).
//
// Every string a user reads comes from the i18n files through t("key").
// Documented in docs/product/I18N.md ("The lint rule").
//
// Reported:
//   - JSX text that contains a letter:            <Text>Good morning</Text>
//   - string or template literals as JSX children: <Text>{"Good morning"}</Text>
//     (also inside ?: and && / || / ??)
//   - the same in user-facing props:              <Button title="Save" />
// Allowed:
//   - t("key"), i18n.t("key") and any other expression
//   - text with no letters: numbers, punctuation, symbols, emoji ("·", "—", "3", "%")
//   - props that are not user-facing (testID, style, nativeID, key, …)
//   - exact strings listed in the `allow` option
//
// Options: { props?: string[] (extra user-facing prop names), allow?: string[] }
"use strict";

/** Props whose string value is shown to, or read out to, the user. */
const USER_FACING_PROPS = [
  "accessibilityHint",
  "accessibilityLabel",
  "alt",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-valuetext",
  "buttonText",
  "cancelText",
  "confirmText",
  "description",
  "emptyText",
  "errorText",
  "headerBackTitle",
  "headerTitle",
  "helperText",
  "label",
  "message",
  "placeholder",
  "subtitle",
  "tabBarAccessibilityLabel",
  "tabBarLabel",
  "text",
  "title",
];

const HAS_LETTER = /\p{L}/u;

function hasLetters(text) {
  return HAS_LETTER.test(text);
}

/** Literal strings (and template parts) an expression can evaluate to directly. */
function literalTexts(node) {
  if (!node) return [];
  switch (node.type) {
    case "Literal":
      return typeof node.value === "string" ? [{ node, text: node.value }] : [];
    case "TemplateLiteral":
      return node.quasis.map((q) => ({ node, text: q.value.cooked ?? q.value.raw }));
    case "ConditionalExpression":
      return [...literalTexts(node.consequent), ...literalTexts(node.alternate)];
    case "LogicalExpression":
      // `x && "text"` shows the right side; `a || "fallback"` / `a ?? "fallback"` can show either.
      return node.operator === "&&"
        ? literalTexts(node.right)
        : [...literalTexts(node.left), ...literalTexts(node.right)];
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
      return literalTexts(node.expression);
    default:
      return [];
  }
}

function propName(attr) {
  const { name } = attr;
  if (name.type === "JSXNamespacedName") return `${name.namespace.name}:${name.name.name}`;
  return name.name;
}

/** @type {import("eslint").Rule.RuleModule} */
module.exports = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow hard-coded user-facing text in JSX; use t(\"key\") from the i18n files (D-009).",
      url: "https://github.com/biblewake/mobile-app/blob/main/docs/product/I18N.md#the-lint-rule",
    },
    schema: [
      {
        type: "object",
        properties: {
          props: { type: "array", items: { type: "string" }, uniqueItems: true },
          allow: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      text: "Hard-coded text \"{{text}}\". Put it in locales/en/common.json and use t(\"key\") (D-009).",
      prop: "Hard-coded text \"{{text}}\" in the user-facing prop `{{prop}}`. Use t(\"key\") (D-009).",
    },
  },

  create(context) {
    const options = context.options[0] ?? {};
    const props = new Set([...USER_FACING_PROPS, ...(options.props ?? [])]);
    const allow = new Set(options.allow ?? []);

    const shouldReport = (text) => {
      const trimmed = text.trim();
      return trimmed !== "" && hasLetters(trimmed) && !allow.has(trimmed);
    };
    const preview = (text) => {
      const oneLine = text.trim().replace(/\s+/g, " ");
      return oneLine.length > 40 ? `${oneLine.slice(0, 37)}...` : oneLine;
    };

    const reportExpression = (expression, messageId, prop) => {
      for (const { node, text } of literalTexts(expression)) {
        if (shouldReport(text)) {
          context.report({ node, messageId, data: { text: preview(text), prop } });
          return; // one report per expression is enough
        }
      }
    };

    return {
      JSXText(node) {
        if (shouldReport(node.value)) {
          context.report({ node, messageId: "text", data: { text: preview(node.value) } });
        }
      },
      JSXExpressionContainer(node) {
        if (node.parent.type === "JSXAttribute") return; // handled with the prop name
        reportExpression(node.expression, "text");
      },
      JSXAttribute(node) {
        const name = propName(node);
        if (!props.has(name) || !node.value) return;
        if (node.value.type === "Literal") {
          reportExpression(node.value, "prop", name);
        } else if (node.value.type === "JSXExpressionContainer") {
          reportExpression(node.value.expression, "prop", name);
        }
      },
    };
  },
};

module.exports.USER_FACING_PROPS = USER_FACING_PROPS;
