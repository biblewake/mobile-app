# The dove in Rive: how the Release 1 file is built (BW-G2-04)

This page explains how `artifacts/mobile/assets/rive/dove.riv` is built, so that A4, A5 and an illustrator can change it safely. The names and rules are in the [companion contract](../contracts/companion-rive.md); this page doesn't repeat them.

## Source

- **Rive file:** the founder's file "Bible Wake" (Rive editor). Edit it there, then export **For Runtime** to `assets/rive/dove.riv`.
- **Art:** the founder's Figma library, *Beyond the Horizon | Asset Library*. It's exported to `docs/private/art/figma/`, which is private and never committed.

The founder's PNGs are flat, outline-free illustrations with soft alpha halos, so they can't be cut into clean moving parts. Following D-020 and D-021, the dove is **redrawn as vector parts** from the mascot's three-quarter side pose. The redraw uses the founder's palette:

| Part | Colour |
|---|---|
| Body | warm white `#F9F3F0` |
| Belly | lavender `#C9C8DA` |
| Wings | `#88A0EE`, with a darker band `#4E74D3` |
| Beak | `#F3AB53` and `#CC7123` |
| Eyes | navy `#101A32` |
| Feet | coral `#F3735C` |

The redraw has no outline (the founder's style), contains no text, and the file is about 28 KB. At 48 pt, filled solid black, it still reads as a dove: small head, beak, long tapered tail and visible legs (design direction §8.2).

## Rig

The artboard `Companion` is 1024 × 1024, with the feet on y = 870 (§8.7). It holds these groups; each one pivots where its parts join:

| Group | Pivot | Moves |
|---|---|---|
| `Dove` | between the feet | hops, take-off, landing, growth scale, fade |
| `Body` | centre of mass | breathing, fluffing |
| `Head` | base of the neck | tilt, look, bob, tuck (flipped for sleep), preen |
| `EyeNear` → `EyeOpen`, `Lid`, `eyeClosed`, `eyeHappy` | eye centre / top of the eye | blink, sleepy lids, closed and happy eyes |
| `EyeFar`, `Beak` | — | blink, size |
| `NearWing`, `FarWing` | shoulder | folded, ready, flap, spread (rotation plus a length stretch) |
| `Tail` | base of the tail | lift |
| `LegFront`, `LegBack` | hip | tuck in flight |

A ground `Shadow` sits outside `Dove`, so it stays on the rail.

`Dove`, `Head`, `Lid` and `NearWing` are exported by name. The CI check reads their pose to tell the persistent states apart, so keep those four names.

## State machine

The machine is `CompanionMachine`. It has two layers.

### `Companion` layer

- The contract's 16 states. Each one plays **one timeline** that combines its motions (contract §3.7). For example, `idle` breathes, blinks twice and preens once in 8 s.
- **Every timeline keys every rig control at frame 0.** This stops a pose leaking from one state into the next. Keep this rule when you add a control.
- `Settle` is a routing state with an empty timeline. One-shots exit into it, and it chooses the persistent state from the current values (§3.6), with a 200 ms blend.
- **Transition order:** in each persistent state, trigger transitions are listed **before** the value exits, highest priority first. Rive doesn't carry a trigger across chained transitions in one frame, so a trigger fired together with a value change must leave the current state directly.
- **Output triggers:** `reactionDone` and `arrivalDone` are fired by actions on the one-shot exit transitions.
- **Reduced motion:** each one-shot has two exits:
  - an 800 ms exit when `reducedMotion` is on
  - an exit at the end of the timeline

### `ReducedMotion` layer

- `MotionOn` keys nothing, so the `Companion` layer shows.
- When `reducedMotion` is on, Any State moves to a still pose that matches the persistent state: `stillIdle`, `stillSleepy`, `stillSleeping`, `stillListening`, `stillReady` or `stillAway`. Each still keys every control, so it overrides all motion.
- These moves blend over 250 ms, so take-off and landing become a fade.

One deviation from the reference model: Rive has no self-transitions, so re-firing the trigger of the one-shot that is playing is ignored. It doesn't restart. Contract 2.0.2 records this.

## Fallbacks

`assets/rive/fallback/dove-<state>.png` holds one 1024 × 1024 transparent PNG per persistent state except `away`. Each is the reduced-motion still, rendered by the Rive web runtime from the exported file. When the rig changes, re-render the five stills the same way: step `CompanionMachine` with `reducedMotion = true` and the state's values, then draw the artboard. Don't redraw them by hand.

## Ark deck scene (`scene.ark`)

`scripts/art/build-ark-layers.py` builds the layers from `03-story/ark-no-nest.png` and `nest.png`:

| File | Content |
|---|---|
| `sky.png` | The sky band, extended upward with a gradient |
| `sea.png` | Calm water from the horizon down |
| `far.png` | A soft haze on the horizon line. The P1 coastline goes here. |
| `mid.png` | Empty. Part of the Ark (roof or mast) isn't in the supplied art. |
| `near.png` | The deck and bow rail, keyed out of the sea by colour |
| `fallback.png` | All layers flattened |
| `nest.png` | The temporary nest, its soft halo cut to a clean edge. Registered as `scene.ark.nest`. |

- **Canvas:** 1440 × 3120 portrait, with the horizon at y = 1781 (57 %) in every layer.
- **Source:** the art is 1536 px wide, so it's scaled 1.85×. A larger export from Figma would make the layers sharper.

## Checks

- `lib/contracts/companion-riv.test.mjs` runs in CI. It loads `dove.riv` with `@rive-app/canvas` and checks the names, enums, properties and defaults against `companion.ts`. Then it steps the machine headlessly to check the rules:
  - every one-shot ends before the 4 s output timeout and fires `reactionDone` once (and `arrivalDone` after `arriving`)
  - the priority interrupts and drops, for every pair of triggers
  - while away, only `takeOff` plays
  - the reduced-motion hold is 800 ms
  - the persistent state is right for every combination of values
- It also checks that the file has no text runs, legacy inputs, events or species names.

## Open

- The founder approved the dove's look (D-022), so `isPlaceholder` is `false` for the dove. The Ark scene layers stay `placeholder: true` until the founder approves them.
- Growth stages 1–3 (P1): `growthStage` is in the view model, but stage 0 is the only body for now.
- Props (olive leaf, keepsakes) and accessories (P1) need attachment points on `Head` and `Body` when they're added.
