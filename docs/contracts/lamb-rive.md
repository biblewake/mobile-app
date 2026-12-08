# Lamb / Rive state contract

| | |
|---|---|
| **Version** | 1.0.0 |
| **Status** | draft |
| **Ticket** | BW-G1-04 |
| **Owner** | A4 Companion |
| **Types** | [`artifacts/mobile/lib/contracts/lamb.ts`](../../artifacts/mobile/lib/contracts/lamb.ts) |
| **Tests** | [`artifacts/mobile/lib/contracts/lamb.test.mjs`](../../artifacts/mobile/lib/contracts/lamb.test.mjs) |

If this page and `lamb.ts` disagree, `lamb.ts` is right and this page gets fixed.

## 1. Purpose

The lamb is the user's companion: they adopt it during onboarding, name it, and it reacts to their Scripture practice (Release 1: "adopt, name, basic reactions"). This contract fixes the boundary between the app and the lamb's Rive file, so that:

- A4 can build the lamb in G2 against a **placeholder** `.riv` (D-004), and the founder-approved art can later replace that file **with no code changes**.
- A5's screens (Home, onboarding, recital, results, alarm) know which app events move the lamb and how.
- The lamb only ever *shows* state. It never owns XP, streaks, growth, adventure timers or anything about the alarm. React Native derives the lamb's inputs from server-settled data and local UI; Rive renders them.

## 2. Definitions

- **Runtime**: `@rive-app/react-native`, the Nitro-based Rive runtime for React Native. Rive is **not installed yet** (checked with `grep` over `artifacts/mobile` and in [REPO_INVENTORY.md §6](../product/REPO_INVENTORY.md#6-versions-in-use); today's animations use `lottie-react-native`). This contract targets **0.5.x** (0.5.20 is the latest, published 2026-11-26), which needs `react-native-nitro-modules` `>=0.35.10 <0.38` and runs only in a development build, not Expo Go.
- **Data binding**: in 0.5.x the legacy state-machine inputs (`setNumberInputValue`, `triggerInput`…), Rive events (`onEventListener`) and text runs **throw**. All control goes through a **view model**: the app writes view model properties, and the `.riv` file's state machine reads them. So in this contract:
  - an **input** is a view model property the app writes (enum, number, boolean) or a trigger property the app fires;
  - an **event back** (output) is a trigger property the `.riv` file fires and the app observes with `useRiveTrigger(path, instance, { onTrigger })`.
- **Persistent state**: a looping state chosen only by the current property values (for example `idle`, `sleeping`).
- **One-shot state**: a reaction played once in response to a trigger (for example `happy`, `celebrating`); afterwards the lamb returns to its persistent state.
- **App event**: an in-app signal the lamb reacts to (§5). These are not analytics events: analytics names and properties belong to the event dictionary (`docs/contracts/events.md`, A1).
- **Server-settled**: a value returned by the reward settlement function (`docs/contracts/reward-settlement.md`, A1), never guessed by the client (rule 6).

## 3. Rive file interface

### 3.1 Names

| What | Name | Notes |
|---|---|---|
| File | `artifacts/mobile/assets/rive/lamb.riv` | Bundled with `require()`, never downloaded at runtime. The placeholder and the final art use the **same path**. |
| Artboard | `Lamb` | The lamb alone, on a transparent background. Scenes (pasture, time-of-day sky) are separate layers drawn by the app, not part of this artboard. |
| State machine | `LambMachine` | The only state machine the app plays. |
| View model | `LambVM` | Bound to `LambMachine` with `dataBind` on `<RiveView>`. |
| View model instance | `Default` | The app uses the file's default instance (`useViewModelInstance(file, { async: true })`). |
| Enums | `LambActivity`, `LambTimeOfDay` | File-level Rive enums with exactly the values in §3.2. |

Conventions: artboard, state machine, view model and enum names are PascalCase; property names are camelCase; Rive state names are the state id with a capital first letter (`idle` → `Idle`).

### 3.2 Inputs: value properties (app → Rive)

| Property | Type | Values | Default | Driven by |
|---|---|---|---|---|
| `activity` | enum `LambActivity` | `resting`, `listening`, `asleep`, `away` | `resting` | Screen and server state (§5) |
| `timeOfDay` | enum `LambTimeOfDay` | `morning`, `day`, `evening`, `night` | `day` | Device local clock (§4) |
| `growthStage` | number | `0`–`3` (newborn, young, growing, mature) | `0` | Server only (§4) |
| `reducedMotion` | boolean | | `false` | OS Reduce Motion setting, or the in-app Celebrations = quiet setting |

**No string properties.** The lamb's name, speech bubbles and every other word are React Native text through i18n, drawn outside the Rive view (D-009). The `.riv` file contains no text runs.

### 3.3 Inputs: trigger properties (app → Rive)

| Trigger | Plays | Priority |
|---|---|---|
| `celebrate` | `celebrating` | 90 |
| `grow` | `growing` | 80 |
| `returnHome` | `returning` | 70 |
| `arrive` | `arriving` | 60 |
| `wake` | `waking` | 50 |
| `cheer` | `happy` | 40 |
| `greet` | `greeting` | 30 |
| `encourage` | `encouraging` | 20 |

### 3.4 Events back: output triggers (Rive → app)

| Trigger | Fired when | The app uses it to |
|---|---|---|
| `arrivalDone` | The `arriving` one-shot ends | Move onboarding from "Meet your lamb" to "Name your lamb" |
| `reactionDone` | Any one-shot ends and the lamb is back in its persistent state | Show the next UI step after a celebration, and to know a reaction finished |

The app **never waits on an output trigger without a timeout** (`LAMB_OUTPUT_TIMEOUT_MS` = 4000 ms). If Rive is missing, slow or broken, the flow carries on as if the trigger had fired.

### 3.5 States

| State | Kind | What it shows (placeholder in brackets) |
|---|---|---|
| `idle` | persistent | Breathing, blinking, looking around [gentle scale pulse] |
| `sleepy` | persistent | Drowsy idle at night, eyes half closed [eyes half shut] |
| `sleeping` | persistent | Curled up asleep, on the ringing alarm screen [curled shape, slow breathing] |
| `listening` | persistent | Ears up, attentive, while the microphone is on during recital [ears raised] |
| `away` | persistent | No lamb: it is out on an adventure; the scene shows the empty pasture [empty artboard] |
| `arriving` | one-shot | Walks in from the edge of the field and looks at the user (onboarding) [slides in] |
| `waking` | one-shot | Stretches awake after the alarm is stopped [stretch] |
| `greeting` | one-shot | Says hello: first Home visit of the day [head tilt] |
| `happy` | one-shot | Small hop: a tap, a correct chunk, a settled activity [hop] |
| `encouraging` | one-shot | Gentle nod after a missed chunk, never sad [nod] |
| `celebrating` | one-shot | Full celebration for a settled milestone [hop, spin, wool tufts] |
| `returning` | one-shot | Comes home from an adventure [slides in from the other side] |
| `growing` | one-shot | Growth-stage transition [scale-up pulse] |

### 3.6 How the state machine chooses a state

The `.riv` file must behave like this (the test file has a reference model of exactly this):

1. **Persistent state**, from the first matching rule (Any State transitions, in this order):

   | # | Condition | State |
   |---|---|---|
   | 1 | `activity = asleep` | `sleeping` |
   | 2 | `activity = listening` | `listening` |
   | 3 | `activity = away` | `away` |
   | 4 | `activity = resting` and `timeOfDay = night` | `sleepy` |
   | 5 | otherwise | `idle` |

2. **One-shots.** Firing a trigger plays its one-shot state, then returns to the persistent state for the *current* values and fires `reactionDone` (and `arrivalDone` after `arriving`).
3. **Priority.** A trigger with a higher priority interrupts a one-shot that is playing. A trigger with lower priority fired during a one-shot is **dropped, not queued**.
4. **Away.** While `activity = away` every trigger is ignored. To bring the lamb home, the app sets `activity` first, then fires `returnHome`.
5. **Growth stage and reduced motion never change which state is chosen.** `growthStage` selects the body design for every state (a skin layer). `reducedMotion = true` makes every state a still pose; a one-shot holds its pose for `LAMB_REDUCED_MOTION_HOLD_MS` (800 ms), then returns. No hops, spins, petals or parallax.
6. **No pointer listeners in the file.** A tap on the lamb is handled by React Native (so accessibility actions work the same way) and sent as an app event.

## 4. What drives each input

| Driver | Inputs it sets | Rule |
|---|---|---|
| **Server-settled progress** | `growthStage`; the `cheer` and `celebrate` triggers after settlement; `activity = away` and `returnHome` for adventures | Only from a settlement or adventure response from the server. Nothing fires while a result is pending (rule 6). Growth stage counts cumulative distinct Scripture-active local days, computed by the server; provisional thresholds 0 / 7 / 30 / 90 days (`LAMB_GROWTH_STAGE_MIN_ACTIVE_DAYS`). Growth never goes backwards. |
| **Alarm outcome** | `activity = asleep` while ringing or snoozed; `activity = resting` and `wake` when stopped | Purely decorative. The alarm screen never waits for the lamb (§7). Stopping without a recital wakes the lamb like any other stop: it is never shamed. |
| **Time of day** | `timeOfDay` | From the device's local clock, display only. Bands start at 05:00 morning, 11:00 day, 17:00 evening, 21:00 night (provisional, `LAMB_TIME_OF_DAY_START_HOUR`). Updated when Home is shown and when a band boundary passes while the view is on screen. |
| **Local UI** | `activity = listening`, `cheer` on a tap or correct chunk, `encourage` on a missed chunk, `arrive` | Feedback only, never a reward. |
| **Device settings** | `reducedMotion` | OS Reduce Motion, or the in-app Celebrations = quiet setting. |

## 5. State table: app events → inputs

Property writes happen first, then the trigger fires. `$payload` means the value the event carries.

| App event | Driver | Writes | Fires | Resulting state |
|---|---|---|---|---|
| `home_shown` | server | `activity` = `away` if the server says an adventure is in progress, else `resting`; `timeOfDay` = current band | | `idle`, `sleepy` or `away` |
| `first_home_today` | clock | | `greet` | `greeting` |
| `time_of_day_changed` | clock | `timeOfDay` | | `idle` ↔ `sleepy` |
| `reduced_motion_changed` | device | `reducedMotion` | | (same state, still poses) |
| `lamb_meet_shown` | ui | `activity = resting` | `arrive` | `arriving` |
| `lamb_named` | server | | `cheer` | `happy` |
| `lamb_tapped` | ui | | `cheer` | `happy` |
| `alarm_ringing_shown` | alarm | `activity = asleep` | | `sleeping` |
| `alarm_snoozed` | alarm | `activity = asleep` | | `sleeping` |
| `alarm_stopped` | alarm | `activity = resting` | `wake` | `waking` |
| `recital_listening_started` | ui | `activity = listening` | | `listening` |
| `recital_listening_stopped` | ui | `activity = resting` | | `idle` / `sleepy` |
| `exercise_chunk_correct` | ui | | `cheer` | `happy` |
| `exercise_chunk_missed` | ui | | `encourage` | `encouraging` |
| `activity_settlement_pending` | server | | | (no change: no reaction before settlement) |
| `activity_settled` | server | | `cheer` | `happy` |
| `activity_settled_milestone` | server | | `celebrate` | `celebrating` |
| `growth_stage_changed` | server | `growthStage` | `grow` | `growing` |
| `adventure_started` | server | `activity = away` | | `away` |
| `adventure_returned` | server | `activity = resting` | `returnHome` | `returning` |

Rules for the app side:

- **Milestone or not.** `activity_settled_milestone` is used when the settlement response reports a milestone (a streak milestone, a unit completed). A confession never celebrates on the confession screen: confessions use `activity_settled` (a nod), per the design direction's quiet confession screen.
- **Celebrations quiet.** With Celebrations = quiet, the app sends `activity_settled` instead of `activity_settled_milestone` and sets `reducedMotion`.
- **Once per activity.** The app reacts to a given settlement once, keyed by its activity session ID (`ActivitySessionId`, a device UUIDv4 from [ids.md](ids.md); payload type `LambSettlementReaction`), so a retried request or a re-render never replays a celebration.
- **Taps** are throttled to one `lamb_tapped` per 1.5 s.

## 6. Naming the lamb (D-012)

Each user names their own lamb in onboarding ("Name your lamb", design direction §4.2) and can rename it later from Me. There is no fixed lamb name.

### 6.1 Rules (`LAMB_NAME`)

Applied in this order, on the client for instant feedback and again on the server, which has the final say:

1. Normalize to Unicode **NFC**.
2. Replace every run of whitespace (spaces, tabs, line breaks, other Unicode spaces) with one ASCII space.
3. Trim leading and trailing spaces.
4. Check:
   - **Length:** 1 to **24** user-perceived characters (grapheme clusters), and at most **64** Unicode code points. The code-point cap is what the server can count, and it stops a "short" name made of long emoji sequences. If `Intl.Segmenter` is not available, the client counts code points against 24 instead (stricter, never looser than the server).
   - **Allowed characters**, each code point: letters and combining marks in any script, numbers, the space, apostrophes (`'` and `’`), hyphen, full stop, emoji, and the characters emoji sequences need (zero-width joiner, variation selector 16, keycap, skin tones, regional-indicator flags, tag characters), plus the zero-width non-joiner that Persian and some Indic scripts need.
   - **Refused:** everything else, including control characters, zero-width spaces, bidi overrides (which can make text display reversed), `<`, `>`, `@`, `/` and `:` (so a name can't look like a link or markup).
   - At least one letter, number, emoji or flag (punctuation alone is refused).
5. Store the normalized result.

Errors are `empty`, `too_long` and `invalid_character`, with i18n keys `lamb.name.error.empty`, `lamb.name.error.tooLong` and `lamb.name.error.invalidCharacter`. Name suggestions for the Shuffle button come from the locale files, not from code.

Names are **not unique** and are **not filtered** in Release 1: only the user sees their lamb's name. Before a name can be seen by anyone else (Friends and Flocks, P1), a moderation and reporting step is added (playbook companion section).

### 6.2 Storage

- The name is stored **on the server**, one lamb per user, keyed by the user ID (the Supabase Auth id, [ids.md](ids.md)), with `adopted_at` and `name_updated_at` timestamps in UTC (`LambCompanionRecord`). A1 owns the table and its SQL; this contract only sets the rules. Suggested server checks: `name = normalize(name, NFC)`, `char_length(name) between 1 and 64`, and a validating RPC (for example `set_companion_name`) that applies §6.1.
- Onboarding allows naming before sign-in ("no account wall before the lamb is named"). As [ids.md](ids.md) does for other pre-sign-in work, the client keeps the name on the device as `pending`, shows it, and writes it to the server once a user session exists. The client never invents a user ID.
- **Offline:** the same `pending` path: the client keeps showing the local name and writes it when back online. If the server refuses it (`rejected`), the client keeps showing the local name and asks the user to choose again on the next Home visit; it never silently drops the name.
- The name is **personal content**: it never goes into logs, analytics events (rule 7) or the Rive file.
- **Pronouns** are provisional (founder question 6): copy refers to the lamb by its name or as "your lamb", never "he" or "she".

## 7. Invariants

1. Every state is reachable from the inputs, and from app events starting at the default values. From any reachable state the lamb can get back to `idle`. (Tested.)
2. The view model has no string properties, and the `.riv` file has no text (D-009). (Tested for the view model; G2 checks the file.)
3. Growth, celebrations and adventures only ever come from server events. Nothing reacts to a pending settlement. (Tested.)
4. Stopping the alarm, with or without a recital, gives the same `waking` reaction; nothing about the alarm uses `encourage`. (Tested.)
5. **The lamb never sits on the alarm's critical path.** The ringing screen renders its Stop and Snooze controls first; the lamb is decorative and appears only if Rive is ready, otherwise its static image. Loading, failing or slow Rive never delays or blocks stopping the alarm (rule 2; playbook: core alarm functions don't depend on Rive).
6. The app never waits on an output trigger for longer than `LAMB_OUTPUT_TIMEOUT_MS`.
7. Rive never owns data: losing the Rive view loses nothing. The inputs can always be rebuilt from server data, the clock and the current screen.
8. No user ID or lamb name goes into a URL, deep link, log, analytics event or the Rive file ([ids.md](ids.md) invariant 7, rule 7). The lamb has no deep link of its own.
9. Missed days never make the lamb sad, sick or smaller. There is no negative mood state (playbook companion section).
10. The `.riv` file's names (artboard, state machine, view model, enums and their values, properties) match `lamb.ts` exactly.

## 8. Errors, fallback and offline

| Situation | Behaviour |
|---|---|
| `.riv` fails to load, or Rive isn't available (Expo Go, web before the canvas runtime is set up) | Show the static fallback image for the persistent state (`LAMB_ASSET.fallbackImages`); `away` shows no lamb. One-shots show the persistent image. Output triggers are treated as fired straight away. |
| A property or trigger is missing from the file | Log a developer warning (no personal data), keep going; treat it like a load failure for that input. |
| Offline | Everything keeps working from cached server state: the last known `growthStage` and adventure state, the local clock and the screen. Settlements made offline are `pending` and give no reaction until they settle; then the reaction plays once, if the screen is still showing. |
| Settlement response arrives after the user left the screen | No reaction is replayed later; Home shows the current state. |
| App backgrounded | Pause the Rive view (`paused` prop); on return, re-send the current values. |
| Reduced Motion on | Still poses, no motion (§3.6). |

## 9. Placeholder implementation plan (G2, A4)

1. **Spike first.** Install `@rive-app/react-native` 0.5.x with a matching `react-native-nitro-modules`, in a dev build on SDK 57 / React Native 0.86 with the New Architecture. Confirm on one Android and one iOS device: it builds, a test file plays, frame rate, memory and battery are acceptable. Record the result in the ticket.
2. **Build the placeholder `lamb.riv`** in the Rive editor (or the Rive CLI / MCP) to exactly this contract: the names in §3.1, the enums and properties in §3.2–3.4, the states and transitions in §3.5–3.6. Art is deliberately simple vector shapes (a wool cloud body, head, ears, dot eyes) in the design tokens' `lamb.wool` colour, with a **diagonal-stripe tag shape** on the body that marks it as placeholder art without using text. Stages 1–3 may reuse the stage 0 body.
3. **Static fallbacks**: export one PNG per persistent state (except `away`) to `assets/rive/fallback/`.
4. **`LambView` component** (A4): takes the current values and a stream of app events, maps them with `LAMB_EVENT_TABLE`, writes the view model with `useRiveEnum` / `useRiveNumber` / `useRiveBoolean` / `useRiveTrigger`, listens for `arrivalDone` and `reactionDone`, and renders the fallback on any error. Screens never touch Rive directly; they only send app events.
5. **Placeholder marking**: `LAMB_ASSET.isPlaceholder = true`. In development builds `LambView` shows a small badge (i18n key `debug.placeholderArt`); release builds show nothing extra.
6. **Schema check in CI**: generate the file's schema with the runtime's `rive-gen-types` tool and add a test that compares its artboards, state machines, enums and view model properties with `lamb.ts`. A file that drifts from the contract fails CI.
7. **Swapping in the real art**: the founder's `.riv` replaces `assets/rive/lamb.riv` (and the fallback PNGs) at the same paths, passes the schema check, and `isPlaceholder` flips to `false`. No other code changes.

## 10. Out of scope

- Personality traits, moods beyond these states, accessories and `accessoryId`, decorations, collections (P1–P2).
- The pasture scene, region art and time-of-day sky (separate scene layers, A5 / later tickets).
- The adventure engine's rules and timers (A4 G2 ticket; this contract only reads its server state).
- Lamb visits and social greetings (P1).
- Speech bubble copy and the brand voice (founder input, §6 of the execution plan).
- Installing Rive or building any screen (G2).

## 11. Dependencies and assumptions

The IDs contract ([ids.md](ids.md), BW-G1-01 part 1) is merged and this contract follows it. A1's settlement and event dictionary contracts were not open yet (`gh pr list`, 2026-12-08), so the remaining rows are assumptions for A1 to confirm or correct:

| Assumption | Needed from |
|---|---|
| **Confirmed by ids.md:** the user ID is the Supabase Auth id (`UserId`, used in `LambCompanionRecord`); activity session IDs are UUIDv4 and the settlement idempotency key, so the app de-duplicates reactions per settlement. Work before sign-in is queued on the device, which is how a lamb name chosen before sign-in waits (§6.2). | IDs contract (BW-G1-01), merged |
| The settlement response includes the lamb's current `growth_stage` (0–3) and a list of milestones reached (at least: streak milestone, unit completed), so the lamb reacts with no local guessing. | Reward settlement (BW-G1-02) |
| Adventure state (in progress, with server start and finish timestamps) is readable from the server. | A4's adventure ticket (G2), A1's schema |
| A `companions` table (or equivalent) holds one lamb per user with the name, growth stage and timestamps in §6.2. | A1 schema (G2) |
| The in-app signals in §5 stay separate from analytics events; any analytics event for the lamb (for example `lamb_named`) carries no name. | Event dictionary (BW-G1-02) |

## 12. Open questions (with the default we use until answered)

| # | Question | Default (provisional) |
|---|---|---|
| 1 | How does the lamb arrive? (founder design question 5) | It walks in from the edge of the field. The `arrive` trigger and `arriving` state cover any story, so changing it needs no contract change. No egg, no hatching. |
| 2 | Pronouns for the lamb (founder design question 6) | Neutral: the lamb's name or "your lamb". |
| 3 | Time-of-day band boundaries | 05 / 11 / 17 / 21 local time. |
| 4 | Growth thresholds, and whether maturity changes the silhouette (playbook) | 0 / 7 / 30 / 90 cumulative active days; same silhouette. Only stage 0 art is needed for Release 1. |
| 5 | Name length | 24 grapheme clusters, 64 code points. |
| 6 | Do correct chunks during an exercise make the lamb hop, or only completed activities? | They do (`cheer`), as local feedback. Switch `exercise_chunk_correct` to no trigger if it feels noisy in testing. |
| 7 | Rive licence: free exports play a short Rive splash screen; paid plans don't (Rive runtime README). | The founder's Rive account and plan are needed before the final `.riv` is exported. Placeholder exports may show the splash. |

**For G2 to verify on device:** Hermes supports the Unicode property escapes in `LAMB_NAME.allowedCodePoint` and `Intl.Segmenter`; if not, use the code-point fallback described in §6.1.

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 2026-12-08 | First draft (BW-G1-04). Aligned with the merged IDs contract: `UserId` and `ActivitySessionId` types, `LambSettlementReaction`, no IDs in URLs or logs; a name chosen before sign-in waits on the device as `pending` (no anonymous identity assumed). |
