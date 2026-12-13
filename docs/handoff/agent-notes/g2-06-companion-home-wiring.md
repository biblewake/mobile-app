# BW-G2-06 prep: the companion and flights on Home (A4, draft notes, no PR)

These are draft notes for review by A0 and A5 before any code is written. They are based on:
- companion contract 2.0.2: §4, §5, §9 step 4
- flight contract 1.1.1: §5 and §9
- navigation 1.2.0: §3.3
- design direction v2: §4.1, §4.7 and §4.8
- PR #34, merged: `dove.riv`, the scene layers and the fallbacks
- PR #39, on hold: the Rive runtime

The backlog has only BW-G2-06's table row so far.

## 1. Who builds what

Home's screen (`app/(tabs)/index.tsx`, BW-G2-07) is **A5's**. A4 hands A5 **one component and two hooks**, so Home never touches Rive, the flight rules or the companion's event mapping:

| A4 exports (`features/companion/`) | A5's Home uses it as |
|---|---|
| `<CompanionScene />` | The top scene: the scene plates, the dove, the flight chip (bottom-left) and the caption line. One component, no props needed beyond `onOpenFlightSheet`, `onOpenReturn` and `onOpenReadinessSheet`. |
| `useFlight()` | `{ chip, start(), claimable }`, for any other part of Home that must know the flight state (for example the Next Step card) |
| `useCompanionEvents()` | `send(event, payload)` for screens outside Home (recital, results, alarm). Each one sends the contract's app events and never sees Rive. |

The pure logic goes in `lib/` so `node --test` covers it (the test rule):
- `lib/companion/companionMachine.ts`: app events → property writes and a trigger
- `lib/flight/flightChip.ts`: the chip state

The React and Rive code goes in `features/companion/`, where the i18n lint rule is an error. All captions are keys.

## 2. CompanionView (contract §9 step 4)

- **Lazy Rive:** `features/companion/RiveCompanion.tsx` is the only file that imports `@rive-app/react-native`. `CompanionView` loads it with `React.lazy` inside an error boundary, as `/dev/rive` does in #39. Reasons: the package creates native objects at import, and expo-router loads every route at start.
- **Fallback:** on any error, while loading, on web or in Expo Go, it renders `COMPANION_ASSET.fallbackImages[persistentState]` (expo-image). For `away` it renders nothing.
- **Inputs:**
  - `values: CompanionValues`: activity, timeOfDay, growthStage, reducedMotion
  - a stream of `{ event, payload }`
  - mapping through `COMPANION_EVENT_TABLE`: write properties first, then fire the trigger, in the same tick. The file evaluates trigger transitions before value exits, so a trigger fired together with a value change still plays.
- **Rive hooks:** `useRiveFile(require(dove.riv))`, then `useViewModelInstance(file, { async: true })`, then `useRiveEnum("activity")`, `useRiveEnum("timeOfDay")`, `useRiveNumber("growthStage")` and `useRiveBoolean("reducedMotion")`. Fire triggers with `instance.triggerProperty(name).trigger()`.
- **Outputs:**
  - `useRiveTrigger("arrivalDone" | "reactionDone", { onTrigger })` resolves a promise per fired trigger
  - every wait races `COMPANION_OUTPUT_TIMEOUT_MS` (4 s)
  - with no Rive (the fallback), outputs resolve on the next tick, so onboarding never stalls
- **reducedMotion** is OS Reduce Motion (`theme.reducedMotion`, A5's hook) OR "Celebrations = quiet". With quiet on, `activity_settled_milestone` is sent as `activity_settled` (contract §5).
- **Once per settlement:** reactions are keyed by `activitySessionId`. Keep a small in-memory and AsyncStorage LRU of the last ~50 ids, so a re-render or retry never replays a celebration.
- **Taps:** `companion_tapped` is throttled to one per 1.5 s. The tap target is a Pressable over the dove, with `accessibilityRole="button"`, a label key (for example `companion.a11y.tap`) and an accessibility action that sends the same event.
- **Dev badge:** `isPlaceholder` is false since D-022, so the `debug.placeholderArt` badge never shows for the dove.

## 3. The flight engine on the client (`lib/flight/flightChip.ts`, pure)

`deriveChip({ runs, energy, progress, localToday, serverNowUtc })` returns one of:

| Chip (design §4.7) | When | Companion `activity` | Tap |
|---|---|---|---|
| `building` (`{ energy, cap: 60 }`) | `decideStart` → `energy_low` | `resting` | readiness sheet |
| `ready` | `decideStart` → ok (also: the intro is not claimed) | `ready` | start the flight (Release 1 has no picker) |
| `inFlight` (`{ returnsAtUtc }`) | an unclaimed run, `runState` = `in_progress` | `away` | small sheet with the return as a **clock time** |
| `back` | an unclaimed run, `runState` = `ready` | `resting`, then `returnHome` **once per run** | the return screen (`adventure.return`) |
| `flownToday` | `decideStart` → `flown_today` | `resting` | readiness sheet |

- It reuses `runState()` and `decideStart()` from `flight.ts`. It decides nothing that the server doesn't also decide; it only chooses what to show.
- **`returnHome` once:** persist `landedRunIds` (AsyncStorage). The first time Home sees a run as `back` and its id isn't stored, it sends `adventure_returned` and stores the id. If the app was closed during the whole flight, the user still sees the landing once, on the next Home visit.
- **Start:**
  1. `useFlight().start()` calls `settle_adventure_step({ step: "start" })` through the settlement client.
  2. While pending: the chip shows a spinner and the dove doesn't move (rule 6: no reaction before settlement).
  3. On `settled`: send `adventure_started` (writes `away`, fires `takeOff`), and the chip becomes `inFlight` with the server's `returnsAt`.
  4. On rejected `not_eligible`: show the chip for `notEligibleReason`, with no dove reaction.
- **Claim:** the return screen claims. On `settled` it shows the keepsake, and an `activity_settled_milestone` celebration when `storyMilestones` is non-empty. Home then re-derives the state, which becomes `completed`, so the chip shows `building` or `flownToday`.
- **Intro flight (onboarding `intro-flight`):** the same `start` and `claim`, with class `intro` (0–1 min). The `inFlight` state can last up to a minute; the screen shows the scene, not a countdown.

## 4. Home events (who sends what)

| Moment | Event | Payload source |
|---|---|---|
| Home gains focus (`useFocusEffect`), and after any settlement while Home is focused | `home_shown` | `activity` from the chip (table above); `timeOfDay` from `COMPANION_TIME_OF_DAY_START_HOUR` and the device clock |
| First Home focus on a new local date (store the date) | `first_home_today` → `greet` | — |
| A time band boundary passes while Home is on screen (timer to the next band start) | `time_of_day_changed` | the new band |
| OS Reduce Motion or the quiet setting changes | `reduced_motion_changed` | boolean |
| Dove tapped | `companion_tapped` | — |
| A run first seen as `back` | `adventure_returned` | — |
| Start settles | `adventure_started` | — |

Recital, results and alarm screens send their own events through `useCompanionEvents()`. Each screen has its own `CompanionView` instance, so Home's instance doesn't receive them; Home re-reads its state on focus.

## 5. The scene (`<CompanionScene>`)

- **Plates:** `scene.ark` layers, back to front: `sky`, `sea`, `far`, `mid`, `near`, then `scene.ark.nest` above `near`, then the dove.
  - Layout: one `View` with absolutely positioned expo-image plates.
  - Fit: `cover` on the shared 1440 × 3120 canvas, so every layer crops identically.
- **Missing layers:** a missing layer is skipped. If all are missing, draw `scene.ark.fallback`, then the token colour `bg.info`.
- **Reduce Motion:** use `scene.ark.fallback` (no parallax).
- **Release 1 parallax:** none, or a very small one on the scroll offset. Keep it off with Reduce Motion.
- **Time of day:** a tint overlay per band over the `sky` and `sea` plates only, never over the dove:
  - morning: warm peach, low alpha
  - day: none
  - evening: amber
  - night: deep blue, about 45% alpha
  The tint values should become tokens. **Ask A5:** is this tokens.ts or a scene-only constant?
- **Anchors on the 1440 × 3120 canvas** (from `build-ark-layers.py`):
  - horizon y = 1781
  - deck rail top at the centre (bow post) ≈ y 2234
  - side rails ≈ y 2300–2340
  - the dove stands on the right-hand rail, about x 980–1100
  - the dove's feet are at 870/1024 of its own square artboard, so place the dove view with its bottom at `railY + (1024 − 870)/1024 × size`
  - the nest goes on the left-hand deck, by the rail, about x 260–520 and y 2420–2560, under the dove's lateral path
  - **measure these on device** in the first PR
- **Scene height vs the brief:** design §4.1 asks for the scene in the top ~40% of the screen, with the horizon about a third from the scene's bottom. With the rail at the bottom of the slot, a 40% slot on a 19.5:9 phone puts the horizon at about 50% of the slot, not 67%: the plates are tall portraits and the rail sits 450–560 canvas px below the horizon. Options for A5:
  1. accept the horizon at about 50% (my recommendation; it still reads as open sea)
  2. make the slot about 50% of the screen
  3. a full-bleed background with the cards over the deck (this hides the nest)
- **Flight chip:** bottom-left. The caption line sits under the scene, in the narrator's third person, as i18n keys:
  - `companion.caption.resting`
  - `companion.caption.ready`
  - `companion.caption.away`
  - `companion.caption.back`
  - `companion.caption.asleep`
  with `{{name}}` from `CompanionRecord.name`.
- **Off-screen take-off:** the `takingOff` one-shot exits the artboard to the upper right. The dove view should sit inside the scene with `overflow: visible` and the artboard square large enough (≈ 38–45% of the scene width), so the exit doesn't clip at the artboard edge. The artboard clips at 1024, which is fine: it fades out by then.

## 6. Tests (all in `lib/`, `node --test`)

- **`lib/companion/companionMachine.test.mjs`:** the event table produces the same visible state as `companion.test.mjs`'s reference model, for every event sequence of length ≤ 3. Also:
  - throttling
  - the settlement dedupe
  - quiet mode turning milestones into `activity_settled`
- **`lib/flight/flightChip.test.mjs`:**
  - every `notEligibleReason` maps to a chip
  - `in_progress` → `back` by server time only (a device clock running ahead doesn't land the dove)
  - `returnHome` once per run across restarts (with an injected store)
  - the intro path
- `companion-riv.test.mjs` (#34) already guards the `.riv`.

## 7a. Answers from A0 (2026-12-09)

1. **Scene height:** the horizon at about 50% of the scene slot is accepted. The tint values go in `tokens.ts` (A0's preference). A5 confirms the placement and the tints in its tabs PR.
2. **Server time:** A1 is asked to add `serverNowUtc` to `SettledResponse` and a read-only `get_home_state()` RPC, in part 5 or a small part of their own. Until then, use the device clock plus the skew from the last settlement, for display only.
3. **Settlement client:** A1 owns it as **BW-G2-10**, in `features/settlement/`. It has request builders for every `settle_*` RPC, a durable offline queue keyed by `activitySessionId`, retry with backoff and replay handling, and comes after A1's part 6 (generated types).
   - Until it lands, `useFlight` codes against a small injected interface, `settle(kind, body) → Promise<SettlementResponse>`, mocked in tests. Never call Supabase directly.
4. **The return route:** `adventure.return` takes no parameter (A5, navigation 1.3.0). The return screen reads the current `ready` run.
5. **Timing:** no G2-06 PR until A5's tabs land.

## 7. Blocked on or questions for others (as first asked; see 7a)

1. **A5: Home and tabs.** These are #37 (the root gate) and part 3 (tabs). My first PR needs the `(tabs)/index.tsx` route, or I hand A5 `<CompanionScene>` for them to place. Also the scene-height choice (§5) and where the tint values live.
2. **A1, server time:** `back` needs the server's now. Add `serverNowUtc` to `SettledResponse`, and add a small read RPC (`get_home_state()`: unclaimed run, energy, story progress, `serverNowUtc`) so Home loads in one round trip under RLS. Fallback until then: device clock plus the skew from the last settlement. That is display-only and the claim stays server-checked, so it's safe; but the chip could say "back" a little early or late.
3. **Settlement client:** there is no client module for `settle_*` RPCs yet (none on main outside the SQL). Who owns the request builder and outbox: A2 (BW-G2-08) or A7 (BW-G2-09)? `useFlight` should call it, not Supabase directly.
4. **Navigation:** the `adventure.return` route should take no param (flight contract question 6, A5's). The return screen reads the current `ready` run.
5. **Native:** #39 must be in the dev build before any `CompanionView` PR can be checked on a device. The code itself is safe without the module (it falls back to the stills).

## 7b. Agreed with A5 (2026-12-09)

- **Home:** `<CompanionScene testID="home-scene" height={useHomeSceneHeight()} />`. The height is 40% of the window, clamped to 240–380 pt, and must be honoured. A5 owns `app/(tabs)/index.tsx` and does the swap. A4 exports `CompanionScene`, `useFlight` and `useCompanionEvents` from `features/companion/index.ts`. A5's Next Step card reads `useFlight()`.
- **Locale keys:** all A4 keys sit in one top-level `"companion"` block in `locales/en/common.json`.
- **Tints:** A5's PR #48 (tokens 1.3.0) adds `sceneTints` and `SceneTimeOfDay`, keyed morning / day / evening / night, each `{ color, opacity }`. Tune the values in my PR if needed (a value change plus a changelog line).
- **Onboarding:** A5 owns `app/onboarding/**`.
  - `<MeetCompanionStep onDone />` is just the scene, with no button. A5 adds the caption and the button, which turns on at onDone or after 4 s.
  - The name step is A5's; it sends `companion_name_saved` through `useCompanionEvents`.
  - `<IntroFlightStep onDone />` owns its beats and buttons, full-screen, with no footer from A5.
- **A5's files:** `app/onboarding/**`, `app/(tabs)/index.tsx`, `app/(tabs)/learn/**`, `features/{home,learn,onboarding}/**`, `tokens.ts`, `navigation.ts`, and the home / learn / onboarding / nav keys.
- **A4's files:** `features/companion/**`, `lib/companion/**`, `lib/flight/**`, and the companion keys.
- **PRs:** #49 is part 1 (pure logic).
