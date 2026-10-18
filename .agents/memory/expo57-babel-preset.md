---
name: Expo SDK 57 Babel preset resolution
description: A Metro transformFile error can hide an unresolved Babel preset during a clean native build.
---

When `babel.config.js` explicitly names `babel-preset-expo`, declare that preset directly in the mobile workspace using a version aligned with the installed Expo SDK. A transitive copy nested under Expo is not a reliable substitute for resolution from the app root.

**Why:** Expo Launch's native bundle phase failed with `Cannot read properties of undefined (reading 'transformFile')`, although a local Expo export succeeded. Metro's error was secondary to a Babel preset that was not reliably resolvable in a clean build.

**How to apply:** For a native-build `transformFile` failure, check whether the Babel config's preset resolves from the mobile app root. Confirm the fix with `expo export:embed`, not only the generic Expo dependency check.
