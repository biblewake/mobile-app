# Companion / Rive state contract

| | |
|---|---|
| **Version** | 2.0.3 |
| **Status** | draft |
| **Ticket** | BW-G1-06 (was BW-G1-04, the lamb contract) |
| **Owner** | A4 Companion |
| **Species** | `dove` (D-017), set by `COMPANION_SPECIES` |
| **Types** | [`artifacts/mobile/lib/contracts/companion.ts`](../../artifacts/mobile/lib/contracts/companion.ts) |
| **Tests** | [`artifacts/mobile/lib/contracts/companion.test.mjs`](../../artifacts/mobile/lib/contracts/companion.test.mjs) |

If this page and `companion.ts` disagree, `companion.ts` is right and this page gets fixed.

## 1. Purpose

The companion is the user's own animal friend: they adopt it during onboarding, name it, and it reacts to their Scripture practice (Release 1: "adopt, name, basic reactions"). Since D-017 the companion is a **dove**, in the world *Beyond the Horizon* (first arc: *From the Ark to the Olive Grove*, inspired by Genesis 8:6–12).

This contract fixes the boundary between the app and the companion's Rive file, so that:

- A4 can build the companion in G2 against a **placeholder** `.riv` (D-004), and the founder-approved art can later replace that file **with no code changes**.
- A5's screens (Home, onboarding, recital, results, alarm, flights) know which app events move the companion and how.
- The companion only ever *shows* state. It never owns XP, streaks, growth, flight timers or anything about the alarm. React Native derives the companion's inputs from server-settled data and local UI; Rive renders them.

The contract is **species-neutral**. Code identifiers, Rive names inside the file, i18n keys and routes all say `companion`. The species is configuration: `COMPANION_SPECIES = "dove"` picks the `.riv` file name and the fallback image names, and nothing else.

## 2. Definitions

- **Runtime**: `@rive-app/react-native`, the Nitro-based Rive runtime for React Native. Rive is **not installed yet** (checked with `grep` over `artifacts/mobile` and in [REPO_INVENTORY.md §6](../product/REPO_INVENTORY.md#6-versions-in-use); today's animations use `lottie-react-native`). This contract targets **0.5.x** (0.5.20 is the latest, published 2026-11-26), which needs `react-native-nitro-modules` `>=0.35.10 <0.38` and runs only in a development build, not Expo Go.
- **Data binding**: in 0.5.x the legacy state-machine inputs (`setNumberInputValue`, `triggerInput`…), Rive events (`onEventListener`) and text runs **throw**. All control goes through a **view model**: the app writes view model properties, and the `.riv` file's state machine reads them. So in this contract:
  - an **input** is a view model property the app writes (enum, number, boolean) or a trigger property the app fires;
  - an **event back** (output) is a trigger property the `.riv` file fires and the app observes with `useRiveTrigger(path, instance, { onTrigger })`.
- **Persistent state**: a looping state chosen only by the current property values (for example `idle`, `sleeping`).
- **One-shot state**: a reaction played once in response to a trigger (for example `happy`, `celebrating`); afterwards the companion returns to its persistent state.
- **Motion**: a named animation timeline inside the `.riv` (for example `perch`, `takeoff`, `land`). States are built from motions (§3.7). The app never plays a motion directly.
- **Flight**: the display term for what the code calls an **adventure** (D-017). Internal identifiers (`adventure_started`, `settle_adventure_step`, `adventureRunId`) keep the word *adventure*.
- **App event**: an in-app signal the companion reacts to (§5). These are not analytics events: analytics names and properties belong to the event dictionary (`docs/contracts/events.md`, A1).
- **Server-settled**: a value returned by the reward settlement function (`docs/contracts/reward-settlement.md`, A1), never guessed by the client (rule 6).

## 3. Rive file interface

### 3.1 Names

| What | Name | Notes |
|---|---|---|
| Species | `dove` | `COMPANION_SPECIES`. The only species in `COMPANION_SPECIES_LIST` for Release 1. |
| File | `artifacts/mobile/assets/rive/dove.riv` | Named after the species. Bundled with `require()`, never downloaded at runtime. The placeholder and the final art use the **same path**. |
| Artboard | `Companion` | The dove alone, on a transparent background. Scenes (the Ark deck, the nest, sky and water, time-of-day light) are separate layers drawn by the app, not part of this artboard. |
| State machine | `CompanionMachine` | The only state machine the app plays. |
| View model | `CompanionVM` | Bound to `CompanionMachine` with `dataBind` on `<RiveView>`. |
| View model instance | `Default` | The app uses the file's default instance (`useViewModelInstance(file, { async: true })`). |
| Enums | `CompanionActivity`, `CompanionTimeOfDay` | File-level Rive enums with exactly the values in §3.2. |

Conventions: artboard, state machine, view model and enum names are PascalCase; property names are camelCase; Rive state names are the state id with a capital first letter (`idle` → `Idle`, `takingOff` → `TakingOff`). No name inside the file mentions a species (tested), so a second species would be a second file with the same insides.

### 3.2 Inputs: value properties (app → Rive)

| Property | Type | Values | Default | Driven by |
|---|---|---|---|---|
| `activity` | enum `CompanionActivity` | `resting`, `ready`, `listening`, `asleep`, `away` | `resting` | Screen and server state (§5) |
| `timeOfDay` | enum `CompanionTimeOfDay` | `morning`, `day`, `evening`, `night` | `day` | Device local clock (§4) |
| `growthStage` | number | `0`–`3` (dove: fledgling, young, growing, mature) | `0` | Server only (§4) |
| `reducedMotion` | boolean | | `false` | OS Reduce Motion setting, or the in-app Celebrations = quiet setting |

For the dove, `activity` means:

| Value | The dove |
|---|---|
| `resting` | Perched: on the Ark's rail or in its temporary nest |
| `ready` | Perched with wings ready: a flight can start (the server says so) |
| `listening` | Perched, head tilted, attentive (microphone on during a recital) |
| `asleep` | Tucked in to sleep (while the alarm rings or is snoozed) |
| `away` | Out on a flight: not in the scene |

**No string properties.** The companion's name, the narrator captions and every other word are React Native text through i18n, drawn outside the Rive view (D-009). The dove doesn't talk (design direction v2 §5). The `.riv` file contains no text runs.

### 3.3 Inputs: trigger properties (app → Rive)

| Trigger | Plays | Priority |
|---|---|---|
| `celebrate` | `celebrating` | 90 |
| `takeOff` | `takingOff` | 85 |
| `grow` | `growing` | 80 |
| `returnHome` | `returning` | 70 |
| `arrive` | `arriving` | 60 |
| `wake` | `waking` | 50 |
| `cheer` | `happy` | 40 |
| `greet` | `greeting` | 30 |
| `lookAround` | `curious` | 25 |
| `encourage` | `encouraging` | 20 |

### 3.4 Events back: output triggers (Rive → app)

| Trigger | Fired when | The app uses it to |
|---|---|---|
| `arrivalDone` | The `arriving` one-shot ends | Move onboarding from "Meet your companion" to "Name your companion" |
| `reactionDone` | Any one-shot ends and the companion is back in its persistent state | Show the next UI step after a celebration, and to know a reaction finished |

The app **never waits on an output trigger without a timeout** (`COMPANION_OUTPUT_TIMEOUT_MS` = 4000 ms). If Rive is missing, slow or broken, the flow carries on as if the trigger had fired.

### 3.5 States

The 13 states of version 1.0.0 keep their ids and meanings, mapped to the dove. Three are new: `ready`, `takingOff` and `curious`.

| State | Kind | The dove (placeholder in brackets) |
|---|---|---|
| `idle` | persistent | Perched, breathing, blinking, now and then preening a wing [gentle scale pulse] |
| `sleepy` | persistent | Perched at night, eyes half closed, feathers fluffed [eyes half shut] |
| `sleeping` | persistent | Head tucked under a wing, on the ringing alarm screen [tucked shape, slow breathing] |
| `listening` | persistent | Perched, head tilted toward the user, while the microphone is on [head tilted] |
| `away` | persistent | No dove: it is **flying**, out on a flight. The scene shows its empty perch or nest [empty artboard] |
| `ready` | persistent | *New.* Perched with wings half open, ready to fly: a flight can start [wings raised] |
| `arriving` | one-shot | **Arrival aboard the Ark, as the waters settle:** the dove already lives on the Ark. It hops up onto the deck rail from below the frame, looks out at the horizon, then turns its head to look at the user (onboarding; design direction v2 §4.2) [rises in from below, settles] |
| `waking` | one-shot | Untucks, stretches its wings, blinks awake after the alarm is stopped [stretch] |
| `greeting` | one-shot | Looks at the user with a small head bob: first Home visit of the day [head bob] |
| `happy` | one-shot | A little hop on the perch with a flutter: a settled activity, a correct chunk, the name saved [hop] |
| `encouraging` | one-shot | A gentle nod after a missed chunk, never sad [nod] |
| `celebrating` | one-shot | Full celebration for a settled milestone: wings spread, a happy flutter [hop, spin] |
| `returning` | one-shot | **Landing:** glides back in from a flight and lands on its perch or nest [slides in from the other side] |
| `growing` | one-shot | Growth-stage transition [scale-up pulse] |
| `takingOff` | one-shot | *New.* Flaps and takes off, gliding out of the scene; the machine then settles in `away` [slides out] |
| `curious` | one-shot | *New.* Tilts its head and looks around, when tapped [head tilt] |

### 3.6 How the state machine chooses a state

The `.riv` file must behave like this (the test file has a reference model of exactly this):

1. **Persistent state**, from the first matching rule (Any State transitions, in this order):

   | # | Condition | State |
   |---|---|---|
   | 1 | `activity = asleep` | `sleeping` |
   | 2 | `activity = listening` | `listening` |
   | 3 | `activity = away` | `away` |
   | 4 | `activity = ready` | `ready` |
   | 5 | `activity = resting` and `timeOfDay = night` | `sleepy` |
   | 6 | otherwise | `idle` |

2. **One-shots.** Firing a trigger plays its one-shot state, then returns to the persistent state for the *current* values and fires `reactionDone` (and `arrivalDone` after `arriving`).
3. **Priority.** A trigger with a higher priority interrupts a one-shot that is playing. A trigger with lower priority fired during a one-shot is **dropped, not queued**. Re-firing the trigger of the one-shot that is already playing is also ignored: Rive has no self-transitions, so it does not restart (the visible state is the same as the reference model's).
4. **Away.** While `activity = away`, every trigger is ignored **except `takeOff`** (`COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY`). A flight starts by setting `activity = away` and then firing `takeOff`: the dove takes off, glides out, and the machine settles in `away`. To bring it home, the app sets `activity` first, then fires `returnHome` (the landing).
5. **Growth stage and reduced motion never change which state is chosen.** `growthStage` selects the body design for every state (a skin layer). `reducedMotion = true` makes every state a still pose; a one-shot holds its pose for `COMPANION_REDUCED_MOTION_HOLD_MS` (800 ms), then returns. No hops, flutters, spins, particles or parallax; `takingOff` and `returning` become a short fade out and in.
6. **No pointer listeners in the file.** A tap on the companion is handled by React Native (so accessibility actions work the same way) and sent as an app event.

### 3.7 Motions

Motions are the animation timelines inside the `.riv` (`COMPANION_MOTIONS`). They come from the founder's addendum: its core set (idle/breathe, blink, look/greet, celebrate, flap/glide, takeoff, land, sleep) plus perch, preen and curious, which fit the Release 1 loop. The app never plays a motion; it writes properties and fires triggers, and the state machine plays the motions. The names are here so the artist, A4 and A5 agree, and so the G2 schema check can find them. A placeholder may use one timeline for several motions ("the initial set can combine motions"). The Release 1 file does that throughout: each state has one timeline that combines its motions (timeline and node names are not exported to the runtime, so the schema check verifies behaviour, not motion names). Two helpers sit beside the contract's states: a routing state `Settle` that picks the persistent state after a one-shot, and a second layer `ReducedMotion` that holds the still poses.

| State | Motions |
|---|---|
| `idle` | `perch`, `breathe`, `blink`, `preen` |
| `sleepy` | `perch`, `breathe`, `blink` |
| `sleeping` | `sleep` |
| `listening` | `perch`, `curious` |
| `away` | none (no dove in the scene) |
| `ready` | `perch`, `flap`, `breathe` |
| `arriving` | `flap`, `land`, `look` |
| `waking` | `sleep`, `flap`, `blink` |
| `greeting` | `look` |
| `happy` | `perch`, `flap` |
| `encouraging` | `look` |
| `celebrating` | `celebrate`, `flap` |
| `returning` | `glide`, `land` |
| `growing` | `celebrate` (a dedicated growth transition is P1) |
| `takingOff` | `takeoff`, `flap`, `glide` |
| `curious` | `curious`, `look` |

Twelve motions in all, inside the addendum's "12–16 core animations" target. Not in Release 1: a dedicated growth transition, the social greeting for friends' doves, and hop-between-perches (P1).

## 4. What drives each input

| Driver | Inputs it sets | Rule |
|---|---|---|
| **Server-settled progress** | `growthStage`; the `cheer` and `celebrate` triggers after settlement; `activity = away` with `takeOff`, `activity = ready`, and `returnHome` for flights | Only from a settlement or flight response from the server. Nothing fires while a result is pending (rule 6). Growth stage counts cumulative distinct Scripture-active local days, computed by the server; provisional thresholds 0 / 7 / 30 / 90 days (`COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS`). Growth never goes backwards. |
| **Alarm outcome** | `activity = asleep` while ringing or snoozed; `activity = resting` and `wake` when stopped | Purely decorative. The alarm screen never waits for the companion (§7). Stopping without a recital wakes the dove like any other stop: it is never shamed. |
| **Time of day** | `timeOfDay` | From the device's local clock, display only. Bands start at 05:00 morning, 11:00 day, 17:00 evening, 21:00 night (provisional, `COMPANION_TIME_OF_DAY_START_HOUR`). Updated when Home is shown and when a band boundary passes while the view is on screen. |
| **Local UI** | `activity = listening`, `cheer` on a correct chunk, `encourage` on a missed chunk, `lookAround` on a tap, `arrive` | Feedback only, never a reward. |
| **Device settings** | `reducedMotion` | OS Reduce Motion, or the in-app Celebrations = quiet setting. |

## 5. State table: app events → inputs

Property writes happen first, then the trigger fires. `$payload` means the value the event carries.

| App event | Driver | Writes | Fires | Resulting state |
|---|---|---|---|---|
| `home_shown` | server | `activity` = `away` if a flight is in progress, `ready` if one can start, else `resting`; `timeOfDay` = current band | | `idle`, `sleepy`, `ready` or `away` |
| `first_home_today` | clock | | `greet` | `greeting` |
| `time_of_day_changed` | clock | `timeOfDay` | | `idle` ↔ `sleepy` |
| `reduced_motion_changed` | device | `reducedMotion` | | (same state, still poses) |
| `companion_meet_shown` | ui | `activity = resting` | `arrive` | `arriving` |
| `companion_name_saved` | server | | `cheer` | `happy` |
| `companion_tapped` | ui | | `lookAround` | `curious` |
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
| `adventure_started` | server | `activity = away` | `takeOff` | `takingOff`, then `away` (flying) |
| `adventure_returned` | server | `activity = resting` | `returnHome` | `returning` (landing) |

Rules for the app side:

- **Milestone or not.** `activity_settled_milestone` is used when the settlement response reports a milestone (a streak milestone, a unit completed, or since 2.0.3 a Journey milestone, `journey_milestone` in reward settlement 1.8.0). A confession never celebrates on the confession screen: confessions use `activity_settled` (a nod), per the design direction's quiet confession screen.
- **Celebrations quiet.** With Celebrations = quiet, the app sends `activity_settled` instead of `activity_settled_milestone` and sets `reducedMotion`.
- **Once per activity.** The app reacts to a given settlement once, keyed by its activity session ID (`ActivitySessionId`, a device UUIDv4 from [ids.md](ids.md); payload type `CompanionSettlementReaction`), so a retried request or a re-render never replays a celebration.
- **Ready changes.** When a settlement on Home makes a flight available (or a flight starts on another device), the app sends `home_shown` again with the new `activity`. Other screens don't show `ready`.
- **Taps** are throttled to one `companion_tapped` per 1.5 s.
- `companion_name_saved` is the app event; `companion_named` is the analytics event the server records for the same moment ([events.md](events.md)). They are kept apart on purpose.

## 6. Naming the companion (D-012, applied to the dove by D-017)

Each user names their own companion in onboarding ("Name your dove", aboard the Ark) and can rename it later from Me. There is no fixed name.

### 6.1 Rules (`COMPANION_NAME`)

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

Errors are `empty`, `too_long` and `invalid_character`, with i18n keys `companion.name.error.empty`, `companion.name.error.tooLong` and `companion.name.error.invalidCharacter`. Name suggestions for the Shuffle button come from the locale files, not from code.

Names are **not unique** and are **not filtered** in Release 1: only the user sees their companion's name. Before a name can be seen by anyone else (friends' dove visits and Flocks, P1), a moderation and reporting step is added (playbook companion section).

### 6.2 Storage

- The name is stored **on the server**, one companion per user, keyed by the user ID (the Supabase Auth id, [ids.md](ids.md)), with `adopted_at` and `name_updated_at` timestamps in UTC (`CompanionRecord`). A1 owns the table and its SQL ([reward-settlement.md](reward-settlement.md), "Companion record"); this contract only sets the rules.
- Onboarding allows naming before sign-in ("no account wall before the companion is named"). As [ids.md](ids.md) does for other pre-sign-in work, the client keeps the name on the device as `pending`, shows it, and writes it to the server once a user session exists. The client never invents a user ID.
- **Offline:** the same `pending` path: the client keeps showing the local name and writes it when back online. If the server refuses it (`rejected`), the client keeps showing the local name and asks the user to choose again on the next Home visit; it never silently drops the name.
- The name is **personal content**: it never goes into logs, analytics events (rule 7) or the Rive file.
- **Pronouns are neutral:** copy refers to the companion by its name or as "your dove", never "he" or "she" (founder addendum: gender-neutral expressions).

## 7. Invariants

1. Every state is reachable from the inputs, and from app events starting at the default values. From any reachable state the companion can get back to `idle`. (Tested.)
2. The view model has no string properties, and the `.riv` file has no text (D-009). (Tested for the view model; G2 checks the file.)
3. Growth, celebrations and flights only ever come from server events: `celebrate`, `grow`, `takeOff`, `returnHome`, `growthStage`, and `activity = away` or `ready`. Nothing reacts to a pending settlement. (Tested.)
4. Stopping the alarm, with or without a recital, gives the same `waking` reaction; nothing about the alarm uses `encourage`. (Tested.)
5. **The companion never sits on the alarm's critical path.** The ringing screen renders its Stop and Snooze controls first; the companion is decorative and appears only if Rive is ready, otherwise its static image. Loading, failing or slow Rive never delays or blocks stopping the alarm (rule 2; playbook: core alarm functions don't depend on Rive). The alarm never depends on the companion or on flights.
6. The app never waits on an output trigger for longer than `COMPANION_OUTPUT_TIMEOUT_MS`.
7. Rive never owns data: losing the Rive view loses nothing. The inputs can always be rebuilt from server data, the clock and the current screen.
8. No user ID or companion name goes into a URL, deep link, log, analytics event or the Rive file ([ids.md](ids.md) invariant 7, rule 7). The companion has no deep link of its own.
9. Missed days never make the companion sad, sick, smaller, lost or stranded. There is no negative mood state, no hunger and no harm (playbook; EXECUTION_PLAN §4 rule 8). A flight in progress when days are missed simply waits to be claimed.
10. The `.riv` file's names (artboard, state machine, view model, enums and their values, properties) match `companion.ts` exactly, and none of them names a species. (Tested for the contract; G2's schema check tests the file.)
11. **The dove is an ordinary animal** (rule 8). No state, motion or art shows it as the Holy Spirit or as divine: no halo, no rays of light from above, no descending-from-heaven pose, no speech presented as God's. Flood imagery stays gentle: the story begins as the waters settle.
12. Every state except `away` is built from named motions, and every motion is used by some state. (Tested.)

## 8. Errors, fallback and offline

| Situation | Behaviour |
|---|---|
| `.riv` fails to load, or Rive isn't available (Expo Go, web before the canvas runtime is set up) | Show the static fallback image for the persistent state (`COMPANION_ASSET.fallbackImages`); `away` shows no companion. One-shots show the persistent image. Output triggers are treated as fired straight away. |
| A property or trigger is missing from the file | Log a developer warning (no personal data), keep going; treat it like a load failure for that input. |
| Offline | Everything keeps working from cached server state: the last known `growthStage` and flight state, the local clock and the screen. Settlements made offline are `pending` and give no reaction until they settle; then the reaction plays once, if the screen is still showing. |
| Settlement response arrives after the user left the screen | No reaction is replayed later; Home shows the current state. |
| App backgrounded | Pause the Rive view (`paused` prop); on return, re-send the current values. |
| Reduced Motion on | Still poses, no motion (§3.6). |

## 9. Placeholder implementation plan (G2, A4)

1. **Spike first.** Install `@rive-app/react-native` 0.5.x with a matching `react-native-nitro-modules`, in a dev build on SDK 57 / React Native 0.86 with the New Architecture. Confirm on one Android and one iOS device: it builds, a test file plays, frame rate, memory and battery are acceptable. Record the result in the ticket.
2. **Build the placeholder `dove.riv`** in the Rive editor (or the Rive CLI / MCP) to exactly this contract: the names in §3.1, the enums and properties in §3.2–3.4, the states and transitions in §3.5–3.6, and the motion timelines in §3.7. Art is deliberately simple vector shapes (a rounded body, head, beak, one wing shape per side, tail, dot eyes) in the design tokens' `fill.companion` colour, with a **diagonal-stripe tag shape** on the body that marks it as placeholder art without using text. Motions may be combined as the addendum allows (for example `flap` and `glide` as one timeline). Stages 1–3 may reuse the stage 0 body.
3. **Static fallbacks**: export one PNG per persistent state (except `away`) to `assets/rive/fallback/`, named `dove-<state>.png`.
4. **`CompanionView` component** (A4): takes the current values and a stream of app events, maps them with `COMPANION_EVENT_TABLE`, writes the view model with `useRiveEnum` / `useRiveNumber` / `useRiveBoolean` / `useRiveTrigger`, listens for `arrivalDone` and `reactionDone`, and renders the fallback on any error. Screens never touch Rive directly; they only send app events.
5. **Placeholder marking**: `COMPANION_ASSET.isPlaceholder = true`. In development builds `CompanionView` shows a small badge (i18n key `debug.placeholderArt`); release builds show nothing extra.
6. **Schema check in CI**: generate the file's schema with the runtime's `rive-gen-types` tool and add a test that compares its artboards, state machines, enums and view model properties with `companion.ts`. A file that drifts from the contract fails CI.
7. **Swapping in the real art**: the founder or their illustrator supplies the master dove art (D-018); A4 rigs it to this contract. The final `.riv` replaces `assets/rive/dove.riv` (and the fallback PNGs) at the same paths, passes the schema check, and `isPlaceholder` flips to `false`. No other code changes. The founder's Rive plan is paid, so the export carries no splash (§12 question 7).

## 10. Out of scope

- Personality traits, moods beyond these states, accessories and `accessoryId`, nest decorations, collections (P1–P2). The flight and story contract (BW-G1-07) types personality for P1.
- The scenes: the Ark deck, the temporary and permanent nests, the shore and the grove, sky, water and time-of-day light (separate scene layers, A5 / A4; the asset registry in BW-G1-07 names them).
- The flight engine's rules, timers, regions and story milestones (BW-G1-07; this contract only reads the server's flight state).
- Friends' dove visits and social greetings (P1).
- Caption copy, the opening story copy and the brand voice (founder input, EXECUTION_PLAN §6).
- Sound, including the dawn coo (P1, D-018; never a replacement for the native alarm sound).
- Story props such as the olive leaf the dove brings back (P1). The addendum makes the leaf an earned prop, never part of the base rig; a prop will be an additive view model property.
- Installing Rive or building any screen (G2).

## 11. Dependencies and assumptions

| Assumption | Status |
|---|---|
| The user ID is the Supabase Auth id (`UserId`, used in `CompanionRecord`); activity session IDs are UUIDv4 and the settlement idempotency key, so the app de-duplicates reactions per settlement. Work before sign-in is queued on the device, which is how a name chosen before sign-in waits (§6.2). | Confirmed by [ids.md](ids.md) |
| The settlement response includes the companion's current `growthStage` (0–3) and a list of milestones reached, so the companion reacts with no local guessing. | Confirmed by [reward-settlement.md](reward-settlement.md) (`companion`, `milestones`) |
| A `companions` table holds one companion per user with the name, growth stage and timestamps in §6.2, written only through `set_companion_name` and settlement. | Confirmed by [reward-settlement.md](reward-settlement.md), "Companion record" (draft SQL) |
| Flight state (in progress, with server start and finish timestamps; whether a flight can start) is readable from the server, so `home_shown` can choose `away`, `ready` or `resting`. | BW-G1-07 (flight and story contract), A1's schema |
| The in-app signals in §5 stay separate from analytics events; the analytics event for naming (`companion_named`) carries no name. | Confirmed by [events.md](events.md) |

## 12. Open questions (with the default we use until answered)

| # | Question | Default (provisional) |
|---|---|---|
| 1 | How does the companion arrive? | **Answered by the addendum and design direction v2 §4.2:** aboard the Ark, as the waters settle. The dove lives on the Ark and hops up onto the rail from below the frame; no egg, no light from above. The `arrive` trigger and `arriving` state cover any staging, so a change needs no contract change. |
| 2 | Pronouns | **Answered by the addendum:** gender-neutral. The dove's name or "your dove". |
| 3 | Time-of-day band boundaries | 05 / 11 / 17 / 21 local time. |
| 4 | Growth thresholds, stage names and what each stage looks like and can do | 0 / 7 / 30 / 90 cumulative active days (fledgling, young, growing, mature); same recognizable silhouette. Only stage 0 art is needed for Release 1. Founder to approve the silhouettes. |
| 5 | Name length | 24 grapheme clusters, 64 code points. |
| 6 | Do correct chunks during an exercise make the dove hop, or only completed activities? | They do (`cheer`), as local feedback. Switch `exercise_chunk_correct` to no trigger if it feels noisy in testing. |
| 7 | Rive licence: free exports play a short Rive splash screen; paid plans don't (Rive runtime README). | **Answered:** the founder's Rive account is on a paid plan, so exports carry no splash. |
| 8 | Is a `ready` state worth its own art, or is it the `idle` pose plus a Home badge? | A state of its own ("perches with wings ready" in the addendum's daily lifecycle). If art time is short, the placeholder may reuse `idle` with raised wings. |
| 9 | Should a tap play `curious` (look around) or `happy` (a hop)? | `curious`: the addendum lists "tap to greet, look around". A hop stays for settled activities, so a tap never looks like a reward. |
| 10 | Should the server store the species on the companion row? | **Not yet.** One species ships, so it is build configuration. When a second species exists, A1 adds a `species` column with default `dove` (additive). |
| 11 | Master dove design: silhouette, palette, expression range, rig-ready layers | **Owner decided (D-018):** the founder or their illustrator draws the master dove; Claude (A4) builds the Rive file and the simple motions around it. Style is design direction v2 question 4. Placeholders until the art arrives (D-004). |

**For G2 to verify on device:** Hermes supports the Unicode property escapes in `COMPANION_NAME.allowedCodePoint` and `Intl.Segmenter`; if not, use the code-point fallback described in §6.1.

## Changelog

| Version | Date | Change |
|---|---|---|
| 2.0.3 | 2026-12-12 | Wording only (D-031): a Journey milestone (`journey_milestone`, reward settlement 1.8.0) is a milestone for `activity_settled_milestone`. Flights are deprecated in flight contract 1.2.0; no reaction or input changes. |
| 2.0.2 | 2026-12-09 | The Release 1 `dove.riv` (BW-G2-04). Re-firing the playing one-shot's trigger is ignored (§3.6 rule 3), and each state's motions are combined in one timeline (§3.7). The CI check `lib/contracts/companion-riv.test.mjs` loads the file with the Rive web runtime and verifies the names, the defaults and the §3.6 rules. The founder approved the look (D-022), so `COMPANION_ASSET.isPlaceholder` is now `false` (§9 step 7). No interface change. |
| 2.0.1 | 2026-12-08 | Arrival aligned with design direction v2 §4.2: the dove hops up onto the Ark's rail from below the frame (`arriving` motions `flap`, `land`, `look`; no glide in from the horizon). Open question 7 answered: the founder's Rive plan is paid. No interface change. |
| 2.0.0 | 2026-12-08 | **The dove replaces the lamb (D-017); the contract becomes species-neutral** (BW-G1-06). Renamed from `lamb-rive.md` / `lamb.ts`: every `Lamb*` / `LAMB_*` identifier is now `Companion*` / `COMPANION_*`; Rive names are `Companion`, `CompanionMachine`, `CompanionVM`, `CompanionActivity`, `CompanionTimeOfDay`; the file is `assets/rive/dove.riv`; fallbacks are `dove-<state>.png`; name error keys are `companion.name.error.*`; app events `lamb_meet_shown`, `lamb_named`, `lamb_tapped` became `companion_meet_shown`, `companion_name_saved`, `companion_tapped`. Added `COMPANION_SPECIES` (`dove`). The 13 states keep their ids, mapped to the dove (`away` = flying, `returning` = landing, `arriving` = arrival aboard the Ark). Added the `ready` activity and state, the `takingOff` and `curious` one-shots with the `takeOff` and `lookAround` triggers, `takeOff` as the one trigger allowed while away, and the motion list (§3.7). A tap now plays `curious`. Open questions 1 and 2 answered by the founder's addendum (arrival aboard the Ark, neutral pronouns), question 11 by D-018 (who draws the art); the dove does not talk, so words appear as narrator captions (design direction v2). |
| 1.0.0 | 2026-12-08 | First draft as the lamb contract (BW-G1-04). Aligned with the merged IDs contract: `UserId` and `ActivitySessionId` types, `LambSettlementReaction`, no IDs in URLs or logs; a name chosen before sign-in waits on the device as `pending` (no anonymous identity assumed). |
