# A4 · BW-G2-06 hand-over (2026-12-09)

BW-G2-06 (the companion view and the flight engine in the app) ships in three PRs:
- **#49** (merged): the pure logic. `lib/companion/companionMachine.ts` and `lib/flight/homeFlight.ts`.
- **#55** (merged, 0d6607b): `CompanionScene`, `CompanionView` (the Rive dove, lazy, with PNG stills), the flight chip, `useFlight`, `useCompanionEvents`, `MeetCompanionStep`, `IntroFlightStep`, and the `/dev/companion` playground.
- **#57** (open, branch `claude/g2-06-return-screen`): the return screen `adventure.return` (`/adventure`), `KeepsakeCard` and `useCompanionName()`.

## Public interface (`@/features/companion`)
- `<CompanionScene testID height name variant="home"|"onboarding" onReady />`
  - Home variant: on focus it loads `get_home_state()` and sends `home_shown`. It sends `first_home_today` once per local date, time-of-day changes and reduced-motion changes. Each run's landing plays once.
- `<CompanionView size name style testID />`: the dove alone.
- `useFlight()`: `{ chip, energy, energyCap, returnsAtUtc, isPending, start, claim, refresh }`
- `useCompanionEvents()`: `{ send, waitFor }`. Every wait is capped at 4 s, and resolves at once when no dove is on screen.
- `useCompanionValues()`, `setQuietCelebrations(bool)`
- Names: `useCompanionName()` (`get_companion`, cached in AsyncStorage `companion.name`, offline-safe, null means "Dove"), `setCompanionNameCache(name)` and `refreshCompanionName()`.
- Onboarding: `<MeetCompanionStep onDone />` and `<IntroFlightStep onDone name />`.
- `<FlightReturnScreen name />` and `<KeepsakeCard />`
- `registerCompanionRenderer(load)`: `index.ts` registers `./RiveCompanion`. Web never uses it, and any error falls back to the stills.
- `setCompanionSources({...})`: swaps the data sources (`settleAdventureStep`, `loadHomeState`, `loadCompanionName`). Used by the dev fake.

## Rules kept
- No dove reaction before settlement (rule 6). The intro's beats play from the fixture while its start and claim settle in the background, and the `intro_claimed` celebration waits for the claim's first delivery.
- A flight comes back by server time (`serverNowUtc` plus elapsed device time), never by the device clock.
- Only `RiveCompanion.tsx` imports `@rive-app/react-native`.

## Open items / next owner
- **Device check** (Android dev build with #39):
  - the Rive dove in `/dev/companion`
  - take-off exits to the upper right without clipping
  - Meet's `arrivalDone` arrives before the 4 s cap
  - a Rive error falls back to the stills
  - measure the perch and nest anchors (`features/companion/assets.ts` `ARK_CANVAS`)
- **Founder review:** `companion.intro.keepsake*`, `story.*` and `keepsake.*` are all draft copy.
- **Placeholder icons:** keepsake icons aren't bundled art yet. `KeepsakeCard` draws a Feather glyph on the fallback colour.
- **A5:** pass `useCompanionName()` to Home's `CompanionScene` and `IntroFlightStep`. Call `setCompanionNameCache` after the name step saves.
- **Scripture card** on the return screen: the localized reference and WEB only, no verse text. Release 1 has no links.
- **Rive file:** if the "Bible Wake" Rive file is edited, export to `assets/rive/dove.riv` and run `pnpm test` (see `g2-04-rive-dove.md`).

## Rive native guard (#96, merged 2026-12-10)
- **Crash:** the founder's iPhone hit FATAL "Failed to get NitroModules", then "Lazy element type ... undefined". Cause: Metro's guarded require reports a module-evaluation throw as FATAL and resolves `import()` to undefined. A try/catch can't stop it, so the code must probe before it imports.
- **Rule from now on:** every lazy import of code that uses `@rive-app/react-native` goes through `riveLazyLoader(load, fallback)` (`features/companion/riveNative.ts`, built on `lib/companion/nativeLazy.ts`). It never imports when Nitro or `RiveFileFactory` is missing, and it always resolves to a component.
- `/dev/rive` shows `riveNativeDiagnostics()` when it falls back: the turbo module, the proxy, `RiveFileFactory` and Expo Go.
- **EAS build 701f894b** (commit 76b0fd8): it links and compiles NitroModules 0.37.2 and RNRive 0.5.20 under the New Architecture. The crash most likely came from another client (Expo Go or an older dev build); A0 is asking the founder. Pod install warns that RNRive uses SPM static linking. Try `USE_FRAMEWORKS=dynamic` only if linker errors appear.

## G3.5 Phase 1: assets, Companion and Scene (#100, merged 2026-12-12)
- **Assets:** `artifacts/mobile/assets/illustrations/{companion,scenes,environments,collectibles,cosmetics}/*.webp`. All 48 library assets, original fills, trimmed, WebP with alpha, 3.0 MB.
  - `manifest.json` has each asset's id, file, exact Figma name, tile and node ids, and size.
  - To re-export: `python scripts/art/export-figma-library.py <dir of raw PNGs per group>`. The mapping table is in that script. Figma's raw images don't come back in tree order, so map them by eye.
- **Code:**
  - `features/companion/illustrations.ts` holds the literal requires; it is generated from the manifest, and a test checks that it stays in step.
  - `lib/companion/companionArt.ts` holds the pose, expression and stage resolver, `POSE_FOR_STATE` and `POSE_FOR_TRIGGER`, and `sceneArtFor(chapter, timeOfDay)`.
- **Components:**
  - `<Companion pose expression size stage|growthStage accessory? />`: art is bottom-aligned; accessories show on the standing and branch poses only.
  - `<Scene chapter timeOfDay height perch? widthHint? />`: each chapter has a perch, props and `anchorX`; the dove is capped at a quarter of the slot's width.
- **Live dove:** `CompanionView`'s stills now use the new art (state pose, or the reaction's key pose). Rive stays dormant behind the #96 probe.
- **Drop-ins:** `CompanionScene` (Home and onboarding) uses `Scene`. The welcome step's `ScenePlaceholder` shows the Ark plus a waving dove. The alarm ringing screen still uses the old `COMPANION_STILLS.sleeping` (untouched).
- **Dev gallery:** `/dev/companion` → "Illustration gallery" (`components/dev/IllustrationGallery.tsx`).
- **The founder's frame export** is at `C:\dev\biblewake\docs\private\figma-export\` (531 PNGs at 2x; `index.json` maps file to node). It's private: never commit it. Use it to look; get clean assets through Figma.
- **Art gaps, passed to the founder by A0:**
  - `1:44` has grey smudges baked into its source PNG.
  - There's no adult growth stage art.
  - "olive tree no nest" is a branch.
  - Accessory anchors are approximate until a rig with anchor points exists.
- **Next, Phase 2 (likely A4):** Journey and Dove Profile. See `docs/design/redesign/audit/01-assets-home-companion.md` (pages 16:27 and 19:27), plus D-031 (progress by Scripture days).
