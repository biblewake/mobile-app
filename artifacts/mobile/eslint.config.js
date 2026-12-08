// ESLint flat config for the Expo app.
// https://docs.expo.dev/guides/using-eslint/
//
// Run with `pnpm --filter @workspace/mobile lint`. CI fails on errors only;
// warnings are shown but do not block a pull request.
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "dist-*/*", ".expo/*", "android/*", "ios/*", "static-build/*"],
  },
  {
    // Plain Node scripts (CommonJS), not app code.
    files: ["scripts/**/*.js", "server/**/*.js", "*.config.js"],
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
      // User-facing text moves to the i18n string files anyway (D-009), and
      // G1 adds a rule that blocks hard-coded text.
      "react/no-unescaped-entities": "off",
    },
  },
]);
