# Flight and story contract

| | |
|---|---|
| **Version** | 1.2.0 |
| **Status** | draft |
| **Ticket** | BW-G1-07 |
| **Owners** | A4 Companion (story, templates, assets); A1 Backend (tables, `settle_adventure_step`) |
| **Depends on** | [Companion](companion-rive.md) 2.0.0, [reward settlement](reward-settlement.md) 1.2.0, [events](events.md) 1.2.0, [IDs](ids.md), [design tokens](design-tokens.md) |
| **Types** | [`artifacts/mobile/lib/contracts/flight.ts`](../../artifacts/mobile/lib/contracts/flight.ts), [`assets.ts`](../../artifacts/mobile/lib/contracts/assets.ts) |
| **Fixture** | [`artifacts/mobile/fixtures/story/release-1-ark.json`](../../artifacts/mobile/fixtures/story/release-1-ark.json) |
| **Tests** | [`artifacts/mobile/lib/contracts/flight.test.mjs`](../../artifacts/mobile/lib/contracts/flight.test.mjs): an in-memory model of the flight part of `settle_adventure_step` |

If this page and `flight.ts` / `assets.ts` disagree, the code is right and this page gets fixed.

> **Deprecated in 1.2.0 (D-031, D-033):** Journey milestones now progress by Scripture-active days
> (reward settlement 1.8.0, `journey_milestones`), with no energy and no timers. Daily standard
> flights, energy spending, `decide_start` / `nextStart` and flight-claimed `story_milestones` keep
> working unchanged until the redesigned app stops calling them, then retire in a later migration.
> The onboarding intro flight stays available but nothing requires it. Story templates stay, for
> stories shown at a milestone celebration (`journey_milestones.story_template_id`).

## 1. Purpose

The dove goes out on **flights**, fuelled by the user's Scripture practice, and comes back with a short story and a keepsake. A few flights carry **story milestones** that move the story *From the Ark to the Olive Grove* (inspired by Genesis 8:6–12; D-017). This contract fixes:

- the regions, milestones and flight states
- the rules for starting and claiming a flight, on top of the existing settlement design
- the story template contract
- the unlock policy
- personality traits (P1-ready)
- the **asset registry**, so art can arrive late without code changes
- the Release 1 fixture

It changes **nothing** about the reward architecture: flights settle through the existing `settle_adventure_step`, in the one reward ledger, idempotently. The settlement and event contracts change **additively** only. Nothing about the alarm depends on flights (rule 2).

## 2. Definitions

- **Flight**: the display term (D-017). Internally it is an **adventure**: the activity type `adventure_step`, the RPC `settle_adventure_step`, the id `adventureRunId`, the table `adventure_runs` and the events `adventure_started` / `adventure_claimed`. Nothing is renamed for cosmetic reasons (addendum).
- **Run**: one flight, from start to claim.
- **Intro flight**: the onboarding flight. It is free, happens once per user, has no wait, and claims `intro_claimed`.
- **Standard flight**: every other flight. It costs a full readiness bar (60 energy). At most one starts per local day.
- **Story template**: a reusable short story with a keepsake (§6). A run reserves one template version when it starts.
- **Milestone**: a one-time story beat, such as the olive leaf. It is claimed at most once per user.
- **Narrative version**: an integer per region, bumped when that region's story is rewritten. Each run records the version it was flown under, and analytics carry it.
- **Release**: `R1` (Release 1, P0), `P1` or `P2`. Content for a release that isn't switched on is never offered. **Release 1** (D-018, D-019) is the Ark: meeting and naming the dove aboard it, the temporary nest, the intro flight with its immediate return (`intro_claimed`), and **daily standard flights from the Ark** with a small reviewed set of Ark stories (about 8). The olive leaf, the First Shore, the Olive Grove, personality and the dove's sound are P1.

## 3. Regions

| Key | Release | Narrative version | Unlocked by | Scene asset |
|---|---|---|---|---|
| `ark` | R1 | 1 | open from the start | `scene.ark` |
| `first_shore` | P1 | 1 | `land_discovered` | `scene.first_shore` |
| `olive_grove` | P1 | 1 | `nest_established` | `scene.olive_grove` |

Region names are i18n keys (`story.region.<key>.title`, with the key in camelCase). Later regions (the Vineyard, Valley and others) are added with new keys. The keys above never change.

## 4. Story milestones and the unlock policy

**Milestones, not calendar days** (addendum, "recommended unlock policy"). Every unlock depends only on claimed milestones and completed flights, counted over all time. Nothing reads a date (tested), so missed days pause the story and the next flight resumes it exactly where it stopped.

| # | Milestone | Release | Flight | Region | Template | Requires (provisional) | Unlocks |
|---|---|---|---|---|---|---|---|
| 1 | `intro_claimed` | R1 | intro | `ark` | `ark.intro` | none | — |
| 2 | `olive_leaf_found` | P1 | standard | `ark` | `ark.olive-leaf` | `intro_claimed`, ≥ 1 completed standard flight | — |
| 3 | `land_discovered` | P1 | standard | `ark` | `ark.land-sighted` | `olive_leaf_found`, ≥ 2 completed standard flights | `first_shore` |
| 4 | `nest_established` | P1 | standard | `first_shore` | `first_shore.a-place-to-call-home` | `land_discovered`, ≥ 3 completed standard flights, ≥ 2 distinct shore discoveries | `olive_grove` |

- **Deterministic.** When a standard flight starts and the next milestone in order has its prerequisites met (`milestoneDue`), the server reserves that milestone's template. The olive leaf is a guaranteed beat, never a random drop: for an active user it is the second standard flight. While a milestone is due, its region is the only destination (`region_locked` otherwise), so the beat can't be skipped. If the milestone's template isn't published yet, the flight uses a repeatable story and the milestone waits.
- **Pacing.** With one standard flight a day, a typical user claims the olive leaf on flight 2, sees land on flight 3 and builds the nest around flight 6. That matches the addendum's "land in roughly 3–5 Scripture-active days, nest around the first week" (tested). Growth stage and story progress are independent: a fledgling can reach the grove.
- **Release 1** ships one milestone, `intro_claimed` (D-018), and then daily standard flights from the Ark with repeatable stories (D-019). The P1 milestones are in the contract now, so the data and events are stable, but they never come due while P1 content is switched off (tested).

## 5. Flights

### 5.1 States

The addendum's four states:

| State | Meaning | Derived from | Companion (companion contract) | Home flight chip (design direction v2 §4.7) |
|---|---|---|---|---|
| `available` | No run is active and a flight can start | the start rules (§5.3) | `activity = ready` | Ready to fly |
| `in_progress` | The dove is away | `claimedAt` is null and server now < `returnsAt` | `activity = away` | In flight · back around *clock time* |
| `ready` | Back with a discovery, waiting to be claimed | `claimedAt` is null and server now ≥ `returnsAt` | `activity = resting`, then `returnHome` once | Back with a discovery |
| `completed` | Claimed | `claimedAt` is set | `resting` | — |

When no flight can start, the chip shows *Building readiness* (`energy_low`) or *Flown today* (`flown_today`). A run is only ever `in_progress`, `ready` or `completed` (`runState`). Completion is **derived from server timestamps** and never stored as a separate flag. The claim **never expires**.

### 5.2 Timing (provisional server config, table `flight_rules`)

| Class | Minutes (min–max, default) | Release | Used for |
|---|---|---|---|
| `intro` | 0–1, default 0 | R1 | The intro flight: back immediately, never a forced wait |
| `early` | 30–60, default 45 | R1 | The first 3 standard flights (`EARLY_FLIGHTS_BEFORE_STANDARD`) |
| `standard` | 120–240, default 180 | R1 | Standard flights after that |
| `extended` | 360–480 | P1 | When longer content exists |
| `expedition` | 1–3 days | P2 | Multi-day expeditions |

`startedAt` is the **server's** clock when the start settles. `returnsAt = startedAt + duration`, also on the server. The device's clock never moves a flight forward. The app shows the return as a clock time, never a countdown.

### 5.3 Rules for `start` (`decideStart`)

Checked in this order. The first one that fails is the `notEligibleReason`:

1. **One active flight** (`active_flight`): any unclaimed run, `in_progress` or `ready`, blocks a new start, the intro included. Claiming is one tap.
2. **Intro:** once per user (`intro_already_claimed`). It is free and always `ark.intro`.
3. **Standard flights need the intro first** (`intro_not_claimed`).
4. **One standard flight per local day** (`flown_today`), counted by the start's local date (the settlement contract's local-date rules, with `deviceTimeZone`). The intro doesn't count.
5. **Energy** (`energy_low`): 60. The start spends it in the ledger (`RewardLine`, energy −60), as settlement 1.0.0 already does. Readiness carries over until it is used.
6. **Destination:** a due milestone's region, or else the region the user picked (`regionKey`), or else the most recently unlocked region. A region that is locked or not released gives `region_locked`.
7. **Story** (`no_eligible_template`): the due milestone's template, or else a repeatable (§6.3). If no story is eligible, nothing is spent and no story is invented.

### 5.4 Rules for `claim`

1. The run must exist for this user (`unknown_run`) and be unclaimed (`already_claimed`).
2. It must be `ready` by the **server** clock (`not_returned_yet`). A claim built offline after the return settles whenever it arrives. A device clock running ahead can't bring the dove home early.
3. The choice, if any, must belong to the reserved template (`invalid_choice`). There are no choices in Release 1.
4. In one transaction, the claim:
   - stores `claimedAt` (server), the choice and the keepsake
   - claims the run's milestone if it isn't claimed yet (unique per user and milestone, `on conflict do nothing`)
   - unlocks the milestone's region
5. A claim gives **no XP and no energy**, and never counts for the streak (settlement 1.0.0). So the 14-day offline reward window doesn't apply: a claim's story, keepsake and milestone settle **however late it arrives**.

### 5.5 Idempotency (milestones can't duplicate)

Duplicates are blocked at four layers:

- **Same request retried:** the settlement row is keyed by `activitySessionId`. A replay returns the stored result with empty `milestones`, `storyMilestones` and `unlockedRegions` (settlement idempotency rules 1–3).
- **Same run, a different session** (another device, a second tap): `already_claimed`.
- **Same milestone, another run:** the primary key `(user_id, milestone)` on `story_milestones`. A milestone template is never reserved again once its milestone is claimed, and the intro is once per user.
- **Analytics:** `story_milestone_reached` has the event id `uuidv5(ns, "<claim session id>|story_milestone_reached|<milestone>")`, so the outbox dedupes it.

All four are tested in `flight.test.mjs`.

### 5.6 What settlement returns (additive, settlement 1.2.0)

- `SettledResponse.adventure?: AdventureStepResult`, holding:
  - `run`: the run as stored
  - `storyMilestones`: first claimed by this step
  - `unlockedRegions`: first unlocked by this step
- The milestone also appears in `milestones` as `{ kind: "story_milestone", value: "<key>" }`, so the companion's `activity_settled_milestone` celebration works with no new path.
- `RejectedResponse.notEligibleReason?` gives the detail behind `not_eligible`.
- Requests may carry `regionKey` (start) and `choiceId` (claim), both optional. `SETTLEMENT_SCHEMA_VERSION` is now `1.1.0`: same major version, so older bodies are still accepted.

## 6. Story templates

### 6.1 Fields (`StoryTemplate`)

| Field | Rule |
|---|---|
| `templateId` | `<region>.<slug>`, stable forever (`ark.intro`) |
| `version` | From 1. A **published** version is immutable; any change is a new version (as for content) |
| `regionKey`, `narrativeVersion` | Where it plays, and under which version of that region's story |
| `kind` | `intro`, `milestone` or `repeatable` |
| `release` | `R1`, `P1` or `P2`. A template is offered only when its release is switched on. Release 1: the intro and the Ark stories |
| `milestone` | The milestone it claims (intro and milestone kinds); null for repeatables |
| `minGrowthStage` | 0–3; later stages open longer stories |
| `prerequisiteMilestones` | Milestones that must be claimed first |
| `textKeys` | `title`, `story`: i18n keys; the text lives per locale (D-009). Story text is fiction, in the narrator's third person, never presented as Scripture (rule 8) |
| `artAssetId` | An asset registry id; usually the region's scene plate (stories reuse scene art) |
| `choices` | 0–3 `StoryChoice`s, each with `choiceId`, text and outcome keys, bounded `traitDeltas` and an optional keepsake override. Every branch is pleasant; none is graded |
| `rewardItemId` | A keepsake (`keepsake.<slug>`), or null |
| `scriptureLink` | Optional. A **reference** to reviewed WEB Scripture (passage path or reference, `engwebp`), never its text, never attached by keyword. Shown apart from the story |
| `editorialStatus` | `draft` → `reviewed` → `published` → `retired` |
| `enabled` | An off switch for a version without retiring it |
| `repeatPolicy` | `once` (intro, milestones) or `after_exhaustion` |

### 6.2 Reservation and retirement

- **Reserved at start.** The run stores `templateId` and `templateVersion`. The claim always uses that version, whatever has happened to the catalogue since.
- **Retiring is safe.** Retiring sets `editorialStatus = retired` and `enabled = false`. The version is never deleted while a run references it (foreign key `on delete restrict`). A started flight still claims, with its story and keepsake (tested). A retired story is never offered again.

### 6.3 Choosing a repeatable story (`selectRepeatable`)

From the region's eligible stories (published, enabled, stage reached, prerequisites claimed), the server picks in this order:

1. a story never started, then the least recently started one
2. then by id

There is no randomness, no paid reroll and no expiring discovery. This "avoids repeats before exhaustion, then cycles gracefully" (addendum) and makes the choice reproducible in tests.

### 6.4 Personality (P1-ready)

Traits: `curiosity`, `courage`, `kindness`, `playfulness`, `tranquility`, `sociability`.

- Values are clamped to 0–100.
- A choice changes at most two traits, each by 0–3.
- A change is **never negative**: nothing is punished.

Traits are fictional and never describe the user's spiritual maturity. **Nothing is stored or shown in Release 1** (D-019): Release 1 templates omit trait deltas or set them to zero (`storyTemplateFitsRelease`, tested), and the app skips the choice step. The types and bounds are here so P1 content can be written against them (`traitDeltasValid`).

## 7. Release 1 fixture

`fixtures/story/release-1-ark.json` holds:

- **region:** `ark`, narrative version 1, scene `scene.ark`
- **milestone:** `intro_claimed` on template `ark.intro`
- **templates**, all release `R1`, editorial status **`draft`**, text as i18n keys only, no choices and no traits, no Scripture link, art `scene.ark`:
  - `ark.intro` v1: kind `intro`, keepsake `keepsake.feather`
  - three placeholder Ark stories for the daily standard flights (D-019), each repeatable after `intro_claimed`: `ark.cloud-shapes` (keepsake `keepsake.sky-sketch`), `ark.gentle-wind` (`keepsake.feather`) and `ark.sunlight-on-water` (`keepsake.sky-sketch`). The ideas come from the addendum's Ark list. **No story prose is written here:** the founder writes or reviews it, and the reviewed Release 1 set is about 8 stories.
- **keepsakes:** `keepsake.feather` and `keepsake.sky-sketch`, with icons in the asset registry

A test checks the fixture against the template contract, the regions, the milestones and the asset registry. The model tests fly the fixture's stories as if published.

The intro's outcome is fixed: one template, one keepsake, no choice, no XP. So onboarding can show the return straight from the fixture while the start and claim settle in the background, offline included. The milestone celebration still waits for settlement (rule 6).

## 8. Invariants

1. One reward ledger. Flights spend energy through `reward_events`. Claims add no XP and no energy. Keepsakes and milestones are story state, not currency.
2. Every milestone is claimed at most once per user. Every run is claimed at most once. (Tested.)
3. At most one unclaimed run per user, and at most one standard flight per local day. (Tested.)
4. Timestamps (`startedAt`, `returnsAt`, `claimedAt`) come from the server clock. (Tested.)
5. No unlock reads a date. Missed days never lose progress, energy, keepsakes or milestones, and never harm the dove (rule 8). (Tested.)
6. A claim never expires, and a retired template never breaks a started flight. (Tested.)
7. The intro flight never makes the user wait. (Tested.)
8. Story text is i18n keys, and Scripture is referenced, never copied (rules 1 and 3).
9. The alarm, learning, confession and streak never depend on flights, regions or story state. No story state gates a Scripture activity.
10. Missing art is never an error (§9).

## 9. Asset registry (`assets.ts`)

Code refers to art **only by asset id**. Each id maps to bundled paths, a release, and a `placeholder` flag (D-004). When the founder's art arrives, it replaces the files at the same paths and the flag flips. No code changes.

| Id | Kind | Release | What |
|---|---|---|---|
| `companion.dove.rig` | rive | R1 | `assets/rive/dove.riv`; artboard, state machine and view model from the companion contract; a fallback id per persistent state (`away`: none) |
| `companion.dove.fallback.<state>` | image | R1 | `assets/rive/fallback/dove-<state>.png` for `idle`, `sleepy`, `sleeping`, `listening` and `ready` |
| `scene.ark` | scene | R1 | The Ark deck with the temporary nest: layers `sky`, `sea`, `far`, `mid`, `near` in `assets/scenes/ark/` |
| `scene.ark.fallback` | image | R1 | A flattened Ark scene; falls back to the colour `bg.info` |
| `scene.ark.nest` | image | R1 | The temporary nest (a coil of rope and straw by the rail), drawn on its own above the `near` plate; draws nothing if missing |
| `icon.keepsake.feather`, `icon.keepsake.sky-sketch` | image | R1 | The Ark keepsakes (addendum: feather, sky sketch); fall back to `bg.sunken` |
| `scene.ark.land_in_view`, `scene.first_shore`, `scene.olive_grove`, `scene.nest` (+ `.fallback`) | scene / image | P1 | Reserved now, so content can name them |

**Fallback chain:**
- Rive → the static image for the state → nothing (the companion is decorative).
- Scene layers → the flattened scene image → a plain token colour.
- Keepsake icon → a plain token-coloured shape.

Reduce Motion uses the flattened scene (no parallax). Time of day is a tint the app applies over the plates; there are no per-time files in Release 1. Tests check that the registry matches the companion contract's names and fallbacks, that every region's scene is registered, and that every scene has a static fallback with a colour behind it.

**No sound assets in Release 1.** The dove's dawn coo is P1 (D-018), and it never replaces the native alarm sound.

The founder or their illustrator draws the master dove; A4 builds the Rive file around it (D-018). Editable source files stay private. Only exported files ship (DOVE_TRANSITION §5).

## 10. Events (additive, event dictionary 1.2.0)

- `adventure_started` gains `flight_class`, `region`, `narrative_version` and `template_id`.
- `adventure_claimed` gains `region`, `narrative_version`, `template_id` and `minutes_after_return` (how late the claim came).
- **New:** `story_milestone_reached` (`milestone`, `region`, `narrative_version`), once per user and milestone. It feeds the **milestone funnel**: `intro_claimed` → first standard flight claimed → `olive_leaf_found` → `land_discovered` → `nest_established`, cohorted by the date of `intro_claimed` and split by `narrative_version`.
- `schema_version` becomes `1.1.0`. `template_id` is an identifier, never story text.

## 11. Draft SQL (A1; not applied in G1)

```sql
-- Story catalogue: one row per template version. Published versions are immutable (trigger as for content).
create table public.story_templates (
  template_id        text not null check (template_id ~ '^(ark|first_shore|olive_grove)\.[a-z0-9]+(-[a-z0-9]+)*$'),
  version            integer not null check (version >= 1),
  region_key         text not null check (region_key in ('ark','first_shore','olive_grove')),
  narrative_version  integer not null check (narrative_version >= 1),
  kind               text not null check (kind in ('intro','milestone','repeatable')),
  milestone          text check (milestone in ('intro_claimed','olive_leaf_found','land_discovered','nest_established')),
  release            text not null check (release in ('R1','P1','P2')),
  body               jsonb not null,                 -- the StoryTemplate fields: text keys, choices, art, keepsake, Scripture link
  editorial_status   text not null check (editorial_status in ('draft','reviewed','published','retired')),
  enabled            boolean not null default true,
  primary key (template_id, version),
  check ((kind = 'repeatable') = (milestone is null))
);

-- Runs keep the internal name (D-017: no cosmetic table renames).
create table public.adventure_runs (
  adventure_run_id   uuid primary key,              -- created on the device
  user_id            uuid not null references public.users(id) on delete cascade,
  kind               text not null check (kind in ('intro','standard')),
  flight_class       text not null check (flight_class in ('intro','early','standard','extended','expedition')),
  region_key         text not null,
  narrative_version  integer not null,
  template_id        text not null,
  template_version   integer not null,
  started_at         timestamptz not null default now(),   -- server clock
  returns_at         timestamptz not null,                 -- server clock
  local_date         date not null,                        -- of the start
  start_session_id   uuid not null references public.activity_settlements(activity_session_id),
  claimed_at         timestamptz,
  claim_session_id   uuid references public.activity_settlements(activity_session_id),
  choice_id          text,
  reward_item_id     text,
  milestone          text,
  foreign key (template_id, template_version) references public.story_templates on delete restrict,
  check (returns_at >= started_at),
  check ((claimed_at is null) = (claim_session_id is null))
);
create unique index adventure_runs_one_active   on public.adventure_runs (user_id) where claimed_at is null;
create unique index adventure_runs_one_intro    on public.adventure_runs (user_id) where kind = 'intro';
create unique index adventure_runs_one_per_day  on public.adventure_runs (user_id, local_date) where kind = 'standard';
create index on public.adventure_runs (user_id, template_id);

-- Milestones: at most one row per user and milestone.
create table public.story_milestones (
  user_id            uuid not null references public.users(id) on delete cascade,
  milestone          text not null check (milestone in ('intro_claimed','olive_leaf_found','land_discovered','nest_established')),
  adventure_run_id   uuid not null references public.adventure_runs(adventure_run_id),
  claim_session_id   uuid not null references public.activity_settlements(activity_session_id),
  narrative_version  integer not null,
  claimed_at         timestamptz not null default now(),
  primary key (user_id, milestone)
);

-- Provisional timings, tunable without an app release.
create table public.flight_rules (
  flight_class     text primary key,
  min_minutes      integer not null,
  max_minutes      integer not null,
  default_minutes  integer not null,
  release          text not null,
  check (min_minutes <= default_minutes and default_minutes <= max_minutes)
);

-- Read own rows; published catalogue readable; no client writes (settle_adventure_step is the only writer).
alter table public.story_templates  enable row level security;
alter table public.adventure_runs   enable row level security;
alter table public.story_milestones enable row level security;
alter table public.flight_rules     enable row level security;
create policy "Read published stories" on public.story_templates for select to authenticated using (editorial_status = 'published' and enabled);
create policy "Read own runs"          on public.adventure_runs   for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own milestones"    on public.story_milestones for select to authenticated using (user_id = (select auth.uid()));
create policy "Read flight rules"      on public.flight_rules     for select to authenticated using (true);
-- Personality (P1) will be an additive table, companion_traits (user_id, trait, value 0-100), written only at claim.
```

`settle_adventure_step` follows §5. It locks the user's `user_balances` row as every settlement does, so starts and claims for one user run one at a time.

## 12. Errors and offline

| Situation | Behaviour |
|---|---|
| Start while offline | Queued like any settlement. The flight starts when the request **arrives** (the server clock): the dove doesn't leave until then, and Home shows "pending". |
| Claim while offline | Queued. It settles whenever it arrives, with no time limit (§5.4). Home shows the return from the run it already has. |
| The intro during onboarding with no network | Shown from the fixture (§7). Start and claim settle later; the celebration waits for settlement. |
| `not_eligible` | Not retried with the same body. The app refreshes its flight state from the server and shows the chip for the reason. |
| Story art missing | The asset registry's fallback chain (§9). |
| A template retired mid-flight | The claim uses the reserved version (§6.2). |

## 13. Out of scope

- Screens (A5, design direction v2 §4.7–4.10), notifications and their copy.
- Collections and inventory screens, decorations, accessories, the Journey map (P1).
- Friends' dove visits and Flocks (P1).
- Writing the 45 P1 stories (A4 with the founder's editorial review).
- Applying any SQL (G2, A1).

## 14. Open questions (with the default we use until answered)

| # | Question | Default (provisional) |
|---|---|---|
| 1 | Does Release 1 ship standard Ark flights after the intro, and how many stories? | **Answered (D-019):** yes, one a day from the Ark, with a reviewed set of about 8 Ark stories. The fixture has 3 placeholders. Until stories are published, standard flights are refused (`no_eligible_template`) and nothing is spent. |
| 2 | Exact milestone prerequisites | The table in §4: olive leaf on standard flight 2, land on flight 3, nest after 2 distinct shore discoveries. Founder to confirm (addendum: "confirm exact prerequisites before shipping"). |
| 3 | Flight durations | Intro 0 min, early 45 min for the first 3 flights, then standard 3 h. Tunable in `flight_rules`. |
| 4 | Does a `ready`, unclaimed flight block the next start? | **Yes** (one active flight). Claiming is one tap and never expires. |
| 5 | Is the region picker shown in Release 1? | No: only the Ark is eligible, so the chip's button is "Let Pip fly" (design direction v2). |
| 6 | The `adventure.return` route's param (navigation contract): run ids are runtime UUIDs, which stay out of URLs. | A5 to change it to no param: the return screen reads the current `ready` run from the flight store. Not changed here (navigation is A5's). |
| 7 | Optional Scripture context for the intro (Genesis 8:6–12 as a reference) | None in the fixture until the founder's theology reviewer approves the wording around it. |
| 8 | Should energy at the cap keep accruing for later? | No: the cap stays 60 (settlement contract). Readiness carries over until used. |
| 9 | Personality in P1: show traits as words only? | Yes, as words ("curious, kind"), never numbers (design direction v2). Release 1 has no traits at all (D-019). |

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.2.0 | 2026-12-12 | Deprecation notice (D-031, D-033): Journey milestones move to Scripture-active days (reward settlement 1.8.0, migration 026). Flights, energy and flight-claimed milestones keep working unchanged until retired; nothing requires them, including the intro. No interface removed. |
| 1.1.1 | 2026-12-09 | BW-G2-04: the Ark deck layers are built from the founder's art, and the registry adds `scene.ark.nest`, the temporary nest on its own layer (design direction v2 §8.9). Registry version 1.1.0. |
| 1.1.0 | 2026-12-08 | D-018 and D-019: Release 1 is the Ark, the intro flight and daily standard flights from the Ark; templates carry a `release` (`storyTemplateFitsRelease`: no traits in Release 1); `FLIGHT_KIND_RELEASE`; the fixture adds 3 placeholder Ark stories (draft, i18n keys only) and `keepsake.sky-sketch`; the registry adds its icon and notes that sound is P1. |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-07): regions, milestones and the unlock policy, flight states and rules, story templates with reservation and retirement, P1-ready personality, the asset registry, the Release 1 fixture, the additive settlement and event changes, and draft SQL. |
