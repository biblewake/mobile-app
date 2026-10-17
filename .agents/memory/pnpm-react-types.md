---
name: pnpm React type resolution
description: TypeScript 6 can resolve React JavaScript instead of declarations from pnpm-isolated Expo dependencies.
---

Make matching React declarations visible at the workspace root when typechecking pnpm-isolated Expo packages.

**Why:** During the SDK migration, dependency declarations resolved React's JavaScript package without its declarations, while app source resolved the correct types. This produced widespread false errors about missing props, children, and React component members. App-local typeRoots did not fix dependency resolution; root-visible React types did.

**How to apply:** If many otherwise-valid Expo components simultaneously fail JSX typing, inspect TypeScript module resolution before changing components or casting their types. Avoid runtime aliases to declaration files.
