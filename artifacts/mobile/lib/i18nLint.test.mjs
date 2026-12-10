// Tests for the i18n lint rule `bible-wake/no-hardcoded-text` (BW-G1-03, D-009).
// 1. Rule cases: hard-coded JSX text is caught; t("key") is allowed.
// 2. Real config: the rule is an error in rebuild folders and off for legacy screens.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint, RuleTester } from "eslint";

const require = createRequire(import.meta.url);
const rule = require("../eslint-rules/no-hardcoded-text.js");
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run("no-hardcoded-text", rule, {
  valid: [
    // Text from the string files.
    `<Text>{t("alarm.ringing.title")}</Text>`,
    `<Text>{i18n.t("streak.dayCount", { count })}</Text>`,
    `<Button title={t("actions.save")} />`,
    `<Pressable accessibilityLabel={t("alarm.ringing.stopButton")} />`,
    `<Text>{t("greeting", { name: companionName })}</Text>`,
    // Variables and user content (a companion name, a verse from the content files).
    `<Text>{companionName}</Text>`,
    `<Text>{verse.text}</Text>`,
    // No letters: numbers, punctuation, symbols, emoji, whitespace.
    `<Text>{count}</Text>`,
    `<Text> · </Text>`,
    `<Text>{"—"}</Text>`,
    `<Text>3 / 12</Text>`,
    `<Text>🔥</Text>`,
    `<View>\n  <Text>{t("a")}</Text>\n</View>`,
    // Props that are not user-facing.
    `<View testID="ringing-screen" nativeID="stop" />`,
    `<Icon name="alarm-outline" />`,
    `<View style={{ fontFamily: "Nunito" }} />`,
    `<Stack.Screen name="alarm/ringing" />`,
    // Strings outside JSX are not this rule's job.
    `const key = "alarm.ringing.title";`,
    // An allow-list entry.
    { code: `<Text>WEB</Text>`, options: [{ allow: ["WEB"] }] },
  ],
  invalid: [
    { code: `<Text>Good morning</Text>`, errors: [{ messageId: "text" }] },
    { code: `<Text>{"Good morning"}</Text>`, errors: [{ messageId: "text" }] },
    { code: "<Text>{`Good morning, ${name}`}</Text>", errors: [{ messageId: "text" }] },
    { code: `<Text>{done ? "Done" : t("a")}</Text>`, errors: [{ messageId: "text" }] },
    { code: `<Text>{error && "Something went wrong"}</Text>`, errors: [{ messageId: "text" }] },
    { code: `<Text>{name ?? "Your dove"}</Text>`, errors: [{ messageId: "text" }] },
    // Non-English text is still hard-coded.
    { code: `<Text>Buenos días</Text>`, errors: [{ messageId: "text" }] },
    { code: `<Text>доброе утро</Text>`, errors: [{ messageId: "text" }] },
    // Mixed: one report per hard-coded piece.
    {
      code: `<View><Text>Streak</Text><Text>{t("a")}</Text><Text>{" days"}</Text></View>`,
      errors: [{ messageId: "text" }, { messageId: "text" }],
    },
    // User-facing props.
    { code: `<Button title="Save" />`, errors: [{ messageId: "prop", data: { text: "Save", prop: "title" } }] },
    { code: `<TextInput placeholder={"Name your dove"} />`, errors: [{ messageId: "prop" }] },
    { code: `<Pressable accessibilityLabel="Stop alarm" />`, errors: [{ messageId: "prop" }] },
    { code: `<Image alt="A dove on the Ark" />`, errors: [{ messageId: "prop" }] },
    { code: `<Tabs.Screen options={{}} tabBarLabel="Home" />`, errors: [{ messageId: "prop" }] },
    // Extra props from options.
    { code: `<Chip caption="New" />`, options: [{ props: ["caption"] }], errors: [{ messageId: "prop" }] },
  ],
});

describe("eslint.config.js scoping", () => {
  const eslint = new ESLint({ cwd: appRoot });
  const hardCoded = `import { Text } from "react-native";
export default function Screen() {
  return <Text accessibilityLabel="Stop">Time to wake up</Text>;
}
`;
  const translated = `import { Text } from "react-native";
import { useTranslation } from "react-i18next";
export default function Screen() {
  const { t } = useTranslation();
  return <Text accessibilityLabel={t("alarm.ringing.stopButton")}>{t("alarm.ringing.title")}</Text>;
}
`;

  async function ruleErrors(code, filePath) {
    const [result] = await eslint.lintText(code, { filePath: path.join(appRoot, filePath) });
    return result.messages.filter((m) => m.ruleId === "bible-wake/no-hardcoded-text");
  }

  const REBUILD = [
    "app/alarm/ringing.tsx",
    "app/auth/sign-in.tsx",
    "app/(activity)/lesson/[pathway]/[unit]/[passage].tsx",
    "app/(tabs)/index.tsx",
    "app/(tabs)/_layout.tsx",
    "app/(tabs)/learn/index.tsx",
    "app/(tabs)/me/settings/alarm.tsx",
    "app/onboarding/name-companion.tsx",
    "app/onboarding/index.tsx",
    "app/onboarding/notifications.tsx",
    "features/home/NextStepCard.tsx",
    "components/ui/Button.tsx",
  ];
  const LEGACY = [
    "app/alarm-ringing.tsx",
    "app/(tabs)/alarms/index.tsx",
    "app/(tabs)/me/settings/index.tsx",
    "app/(tabs)/me/progress.tsx",
    "app/paywall.tsx",
    "components/AlarmCard.tsx",
  ];

  for (const file of REBUILD) {
    it(`errors on hard-coded text in ${file}`, async () => {
      const errors = await ruleErrors(hardCoded, file);
      assert.equal(errors.length, 2, JSON.stringify(errors));
      assert.ok(errors.every((m) => m.severity === 2));
    });
    it(`allows t() in ${file}`, async () => {
      assert.deepEqual(await ruleErrors(translated, file), []);
    });
  }

  it("sees through TypeScript casts in .tsx files", async () => {
    const code = `import { Text } from "react-native";
export const A = () => <Text>{"Save" as string}</Text>;
export const B = () => <Text>{t("actions.save") as string}</Text>;
`;
    assert.equal((await ruleErrors(code, "features/x/A.tsx")).length, 1);
  });

  for (const file of LEGACY) {
    it(`leaves the legacy file ${file} alone`, async () => {
      assert.deepEqual(await ruleErrors(hardCoded, file), []);
    });
  }
});
