# Companion transition: lamb → dove (D-017)

> **Status:** plan, 2026-12-08.
> **Source:** the founder's *Beyond the Horizon* addendum v2.0, kept privately in `docs/private/`. It is read alongside playbook v1.0.
> **Scope:** this changes the companion, the world and the story. It doesn't change the product architecture.

## 1. Impact audit: what exists today

The repository was searched for every lamb, pasture, Psalm 23 and dove reference (2026-12-08).

**Nothing lamb-specific is built or stored yet.** There is no art, no Rive file, no screen, no database table, no migration, no seed data and no user data. Lamb-specific work exists only as G1 contracts and design documents. So:

- No data migration is needed.
- No user upgrade flow is needed.
- The live app (old Supabase project) never had a companion.

| Area | What it holds now | Affected? |
|---|---|---|
| Lamb / Rive contract (`docs/contracts/lamb-rive.md`, `lib/contracts/lamb.ts` and its test) | 13 states, view-model inputs, an event table, naming rules, the placeholder plan | **Yes: rewritten** as a species-neutral companion contract (v2.0.0), with the dove as the first species |
| Navigation contract | `onboarding.meetLamb` / `nameLamb`, the `tabs.pasture` tab, `me.lamb` | **Yes: renamed.** Route structure unchanged |
| Design tokens | `fill.lamb` ("wool"), the `spring.lamb` motion and the "pasture" names | **Yes: renamed** to companion roles. Palette values unchanged until the founder approves art |
| Reward settlement | `LambCompanionRecord` types, growth stages 0–3 at 0 / 7 / 30 / 90 active days, the energy values, adventure start and claim | **Small: renames only.** The thresholds and energy values already match the addendum |
| Event dictionary | `companion_named`, `growth_stage_reached`, `adventure_started` / `adventure_claimed` | **Small: add** narrative version, region and milestone dimensions, and a milestone funnel event |
| Design direction (`docs/design/DESIGN_DIRECTION.md`) | Pasture / Psalm 23 world, lamb onboarding, lamb visuals. It also lists "a bird" among the Finch elements **not** to copy | **Yes: rewritten** for the Ark / shore / grove world, with a stronger point of difference from Finch, whose companion is also a bird |
| Plan, decisions, backlog | References to the lamb | **Done in this change** (EXECUTION_PLAN, D-017) |
| i18n lint test | Sample strings mention a lamb | Cosmetic rename |

**Unchanged:**
- IDs and the content schema
- streak rules
- the native alarm contract and every alarm safety rule
- the i18n rule
- the recital, curriculum, confession and review design
- rewards: one ledger, server-settled
- analytics definitions such as WSEU
- the access switch
- the four-layer navigation and gating rule
- CI

## 2. What the addendum adds that no contract covers yet

The original plan already had "an adventure engine with one short intro adventure" for Release 1, owned by A4 in G2. It had no G1 contract. The addendum makes it concrete, so it gets one now:

- **Regions:** `ark`, `first_shore`, `olive_grove`, each with a narrative version.
- **Story milestones:** `intro_claimed`, `olive_leaf_found`, `land_discovered`, `nest_established`.
  - Each is claimed once, with an idempotency key, through the existing `settle_adventure_step`.
  - There is no second reward ledger.
- **Flight states:** available, in progress, ready, completed.
  - Start and finish times come from the server.
  - One active flight, and one standard flight per local day.
  - An intro flight with no forced wait.
- **Story templates:**
  - Each template has a stable ID, version, region, minimum stage, prerequisites, localized text keys, art ID, choices with bounded trait changes, a reward item, an optional reviewed Scripture link, editorial status and a repeat policy.
  - A template is reserved when a flight starts.
- **Personality traits:** curiosity, courage, kindness, playfulness, tranquility and sociability. They are P1 but belong in the contract now.
- **An asset registry:** asset IDs, artboards, scenes and static fallbacks, so art can arrive late without code changes.

## 3. Release 1 scope (P0) under the dove

This follows the addendum's P0 package and the plan's §1:

- **The dove companion:** adopt, name, basic reactions.
- **Art:** one rig with 5–8 core motions (placeholders until the founder's art arrives) and static fallbacks.
- **Scenes:** the Ark scene, including a temporary nest on the deck.
- **The intro flight:** an immediate return and a discovery. This is the first milestone, `intro_claimed`.
- **The flight engine** wired to settlement and energy.

**P1:** the First Shore, the Olive Grove, the olive leaf, land and nest milestones, the 45-story seed library, personality, collections, friend visits and Flocks, and morning and evening variations.

## 4. Tickets (G1 extension, before G2 starts)

| ID | Owner | Work | Depends on |
|---|---|---|---|
| BW-G1-06 | A4 Companion | **Companion contract v2.0.0 and the renames.**<br>• Turn the lamb contract into a species-neutral companion contract. Code identifiers say `companion`; the species is configuration (`dove`).<br>• Add the dove's motions: perch, takeoff, fly / glide, land, preen, curious.<br>• Rename lamb identifiers in navigation, tokens, settlement, events and the i18n test.<br>• One PR, every test green. | — |
| BW-G1-07 | A4 + A1 | **Flight and story contract plus the asset registry** (§2). New contract files, plus additive changes to settlement and events: milestone claims, region and narrative-version dimensions. Includes the Release 1 milestone fixture (`ark` + `intro_claimed`). | G1-06 |
| BW-G1-08 | A5 Design | **Design direction v2 for *Beyond the Horizon*.**<br>• Rewrite the world, Home (Ark deck → nest), onboarding (meet the dove aboard the Ark), the flight surfaces and the Finch differentiation.<br>• Refresh the Mobbin references where needed.<br>• Updated founder questions.<br>• Doc only. Palette changes are proposed in the doc, not in `tokens.ts`. | — (runs alongside G1-06) |

G2 starts once G1-06 and G1-07 are merged. The parts of G2 that don't touch the companion (backend tables for settlement and streaks, the native alarm, the learning engine) could start earlier, as the addendum allows.

## 5. Assets needed from the founder

These are in order of need. None of them blocks code, because placeholders sit behind the contracts (D-004).

1. **A master dove:**
   - silhouette, palette and expression range
   - front, side, three-quarter, wings-open and wings-closed views
   - rig-ready layers: body, head, eyes and lids, beak, each wing, tail, feet
2. **Growth-stage designs:** 4 (only stage 0 is needed for Release 1).
3. **The Ark deck scene** with the temporary nest:
   - foreground, midground and background layers
   - sky and water layers
   - time-of-day lighting
4. **Static fallback images** for every critical scene and companion state.
5. ~~A paid Rive plan~~: **done.** The founder's Rive account is on a paid plan (2026-12-08), so exports carry no Rive splash screen.
6. **P1 art:** the First Shore and Olive Grove scenes, the permanent nest, the world map, 15 collectible icons, 8 decorations, 5 accessories and 3 region thumbnails.

Editable source files stay private (`docs/private/` or the founder's design tool). Only the exported `.riv` and fallback images ship in the app.

## 6. Risks

- **Finch similarity.** Finch's companion is also a bird, and our design direction had listed "a bird" as something not to copy. The point of difference has to come from the Ark / horizon world, the dove's silhouette and the Scripture loop, not the species. This is covered in G1-08.
- **Theology.** The dove is commonly read as a symbol of the Holy Spirit. The story rules in EXECUTION_PLAN §4 rule 8 address this, and the founder's theology reviewer should see the master dove and the opening copy.
- **Rive runtime.** `@rive-app/react-native` isn't installed yet. The spike from the lamb contract (§9) still comes first in G2, before any rigging.
- **Content review capacity.** 45 stories need editorial review in P1. Release 1 needs only the intro flight.

## 7. Founder decisions still open

These are the addendum's own open decisions, plus what this audit found:

- Approve the master dove and its style. This replaces design questions 4–6; the arrival question is now answered by the addendum: aboard the Ark.
- Exact milestone prerequisites and pacing (proposed in the addendum).
- Final growth-stage silhouettes and what each stage can do.
- Story and Scripture editorial boundaries, and the opening copy.
- The initial scene layout, sound identity (an optional dawn coo) and asset readiness.
- The final minimum P1 content.
- *Answered (D-018):*
  - The tab label is **Home**.
  - Release 1 is the Ark plus the intro flight.
  - The founder or their illustrator makes the master dove.
  - The dove sound comes in P1.
