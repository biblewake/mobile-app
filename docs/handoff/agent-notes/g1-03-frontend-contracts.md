# BW-G1-03 (A5 Frontend) hand-over

- PR #8 design tokens: merged. `lib/contracts/tokens.ts`, `docs/contracts/design-tokens.md`.
  The contrast test darkened 4 draft text colours (link, accent, success, retry). See §6 of the contract.
- PR #15 navigation: merged. `resolveRootLayer` is the gating rule for the G2 root layout.
  G2 is done only when the two gate `todo` tests in `lib/alarmStopPath.test.mjs` pass.
  Link ID patterns are copied from ids.ts (it is import-type-only). A test keeps them identical.
  Confession and adventure IDs are a placeholder `contentSlug`.
- PR #16 i18n lint rule (`bible-wake/no-hardcoded-text`): merged. A0 confirmed `features/` and `components/ui/`. Gaps left for G2: non-JSX strings (`Alert.alert`) and `options={{ title }}` objects.
  It is an error only in `REBUILD_FILES` (eslint.config.js).
  - **G2 writers:** put new code in those folders (`features/`, `components/ui/`, the new app/ route folders).
  - **When rewriting a legacy file in place:** add its path to `REBUILD_FILES`.
- Force-push is blocked by the permission classifier in these sessions. To update an open PR after main moves, merge main into the branch.
