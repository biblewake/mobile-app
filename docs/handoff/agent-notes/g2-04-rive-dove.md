# BW-G2-04: the dove in Rive (A4), hand-over

- **PR #34** (merged) contains:
  - `assets/rive/dove.riv`
  - the 5 fallbacks
  - the Ark layers and `scene.ark.nest`
  - `lib/contracts/companion-riv.test.mjs`
  - companion contract 2.0.2
  - captures in `docs/design/g2-dove/`
  - build notes in `docs/design/companion-rive-build.md`
- **PR #39** (open, native) is the runtime spike: `@rive-app/react-native` 0.5.20 with `react-native-nitro-modules` 0.37.2, and the dev-only `/dev/rive` screen. It waits for A0's EAS batch; the device checklist is in the PR description.

## For BW-G2-06 (CompanionView)
- **Lazy import:** import `@rive-app/react-native` lazily (`React.lazy` or a dynamic `import()`) behind an error boundary. It creates native objects at import, and expo-router loads every route at start, so a top-level import crashes builds without the module. Render the PNG fallback on error.
- **Hooks:** `useRiveFile(require(".../dove.riv"))`, then `useViewModelInstance(file, { async: true })`, then `useRiveEnum`, `useRiveBoolean` and `useRiveNumber`. Fire triggers with `instance.triggerProperty(name).trigger()`. Listen with `useRiveTrigger("reactionDone" | "arrivalDone", instance, { onTrigger })`.
- **Write order:** write properties first, then fire the trigger, in the same tick (contract §5). The file evaluates trigger transitions before value exits, so a trigger fired together with a value change still plays.
- **Re-firing:** firing the trigger of the one-shot that's already playing is ignored; it doesn't restart.

## Rive file "Bible Wake": rules to keep when editing
- Every timeline keys every rig control at frame 0, so no pose leaks between states.
- In each persistent state, trigger transitions are listed before value exits.
- `Dove`, `Head`, `Lid` and `NearWing` are exported by name; the CI test reads their pose.
- The editor keeps a built-in "Instance" view model instance that can't be deleted. `Default` is the file's default instance (tested).
- After any edit, export For Runtime to `assets/rive/dove.riv` and run `pnpm test`.
