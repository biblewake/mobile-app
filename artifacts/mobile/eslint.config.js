// ESLint flat config for the Expo app.
// https://docs.expo.dev/guides/using-eslint/
//
// Run with `pnpm --filter @workspace/mobile lint`. CI fails on errors only;
// warnings are shown but do not block a pull request.
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const bibleWake = require("./eslint-rules");

// Folders and files written for the rebuild (G2 layout in
// docs/contracts/navigation.md). Hard-coded user-facing text is an error here
// (D-009). Legacy screens are not listed, so they still pass CI. When a legacy
// file is rewritten, add its path here in the same pull request; when no
// legacy screen is left, make the rule global and delete this list.
// See docs/product/I18N.md ("The lint rule").
const REBUILD_FILES = [
  "app/alarm/**",
  "app/auth/**",
  "app/(activity)/**",
  "app/(tabs)",
  "app/(tabs)/learn/**",
  "app/(tabs)/alarms/**",
  "app/(tabs)/me/**",
  "app/onboarding/**",
  "features/**",
  "components/ui/**",
];
// Legacy files inside a rebuild folder. Delete each line when the file is rewritten.
const LEGACY_IN_REBUILD_FOLDERS = [
  "app/onboarding/index.tsx",
  "app/onboarding/_layout.tsx",
  // The current alarm list, Settings and Insights, moved into the four-tab
  // layout (BW-G2-03) until BW-G2-07 replaces them.
  "app/(tabs)/alarms/index.tsx",
  "app/(tabs)/me/settings/index.tsx",
  "app/(tabs)/me/progress.tsx",
];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "dist-*/*", ".expo/*", "android/*", "ios/*", "static-build/*"],
  },
  {
    plugins: { "bible-wake": bibleWake },
  },
  {
    // i18n: no hard-coded user-facing text in the rebuild (D-009, BW-G1-03).
    files: REBUILD_FILES.map((dir) => `${dir}/*.{js,jsx,ts,tsx}`),
    ignores: LEGACY_IN_REBUILD_FOLDERS,
    rules: {
      "bible-wake/no-hardcoded-text": "error",
    },
  },
  {
    // Plain Node scripts (CommonJS), not app code.
    files: ["scripts/**/*.js", "server/**/*.js", "eslint-rules/**/*.js", "*.config.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { __dirname: "readonly", __filename: "readonly" },
    },
  },
  {
    // Rules relaxed for the current (pre-rebuild) code, BW-G0-03.
    // The rebuild replaces these screens; revisit when they are gone.
    rules: {
      // React Compiler rules. The legacy screens break them in ~170 places
      // (refs read/written during render, setState inside effects). The
      // compiler is off in app.json, so they do not change behaviour today.
      // Kept visible as warnings so new code can still see them.
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      // Flags plain ' and " inside <Text>, which is fine in React Native.
      // User-facing text moves to the i18n string files anyway (D-009);
      // bible-wake/no-hardcoded-text blocks it in the rebuild folders.
      "react/no-unescaped-entities": "off",
    },
  },
]);
