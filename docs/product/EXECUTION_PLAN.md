# Bible Wake rebuild: execution plan

> **Status: v0.1, approved by the founder on 2026-12-07 (D-013).** G0 is in progress.
> Sources: the founder's product playbook v1.0 (private), the decision log
> ([DECISIONS.md](DECISIONS.md)) and the December 2026 code audit of the current app.
> No dates are promised until G0 confirms the real state of the code and assets.

## 1. What Release 1 contains

Release 1 is the playbook's **P0 core foundation**: the smallest version that delivers the new
experience end to end. Art is placeholder until the founder approves assets (D-004).

| In Release 1 (P0) | Notes |
|---|---|
| Reliable Bible alarm with a guaranteed safe stop, snooze and offline support | Rewards the recital, doesn't enforce it (D-003) |
| Onboarding and the new Home screen | Home shows earned progress and the next suggested action |
| Foundational pathway: Unit 1 "God's Love" | WEB text (D-008); founder-reviewed before publishing |
| Exercise and review engine, with new recital scoring | Word-order-aware scoring, per-mode pass rules, offline fallback |
| Confessions | Short, reviewed, labeled as paraphrase; non-speaking alternative for accessibility |
| Dove companion: adopt, name, basic reactions (D-017) | Placeholder art behind the final Rive state contract |
| Flight (adventure) engine: the Ark scene, a temporary nest and the intro flight with its immediate return (D-017) | Placeholder art; no forced waiting |
| One Scripture streak, XP and energy | Settled on the server, counted once per activity |
| Access control | Everything free for now (D-011). Access checks sit behind one switch so premium can be enabled later |
| Analytics for the core loop | One canonical event per activity |

**Later, not Release 1:**
- **P1:** the First Shore and Olive Grove regions with the olive-leaf, land and nest milestones, stories and collectibles, dove personality, the permanent nest, friends, cooperative challenges, basic Flocks, evening routine, new Insights, notification rules.
- **P2:** shop and currency, more regions, decoration, friend streaks, competition, more curriculum, shared grove, yearly recaps.

## 2. Stages

Each stage ends with a check-in with the founder. The next stage starts only when the exit criteria are met.

### G0: Audit and groundwork
- Inventory the repository: keep, rewrite or delete each module. This includes `api-server`, `mockup-sandbox`, `generated-artifacts` and other Replit leftovers.
- Add CI on every pull request: typecheck, unit tests, lint.
- Make dev-client builds work for Android and iOS through EAS, pointed at the new Supabase project.
- Finish setting up the new project:
  - `feature_flags` table
  - fixes for the database advisor warnings
  - Edge Function secrets (Deepgram, OpenAI)
  - auth providers
  - storage buckets
- Reproduce every audit bug on a device and write a failing test where possible.
- Check that the Expo, Rive, AlarmKit and Android alarm APIs behave as expected on current versions.
- Write the design direction from Finch and other references found through Mobbin (D-014). It feeds the G1 design tokens.

**Exit:** green CI, both dev builds running against the new backend, and a bug list with reproduction steps.

### G1: Shared contracts (frozen before parallel work)
- **IDs:** user, pathway / unit / passage, Bible edition, content version, alarm occurrence, activity session.
- **Content schema:** pathway, unit, passage, verse text per edition, and per-locale fields for chunks, explanations, context and confessions (D-009). Unit 1 becomes the first content fixture.
- **Reward settlement:** one server function per activity type. It is idempotent (a retried request never pays twice) and returns the authoritative XP, energy and streak.
- **Event dictionary:** names, properties and the rule that events are recorded where an activity is settled, not on every tap.
- **Streak rules:** based on the user's local day, with the time zone stored on the server; a single writer.
- **Navigation map and design tokens:** screens, tabs, deep links (the alarm opens the right screen), colors, type and spacing.
- **Companion (dove) / Rive state contract:** states, inputs and events, so placeholder art can later be swapped for real art without code changes.
- **Native alarm interface:** schedule, cancel, snooze, stop, occurrence IDs and the offline cache. One shared API for iOS and Android.
- **i18n setup:** `expo-localization` and `i18next`, string files, and a lint rule that blocks hard-coded text.

**Exit:** contracts committed under `docs/contracts/` with version numbers, plus fixtures every workstream can build against.

### G2: Parallel build
Each workstream builds against the G1 contracts and fixtures, in its own branch and folder (see section 3). Contract changes go through the coordinator; nobody edits another workstream's files.

**Exit:** each workstream meets its ticket acceptance criteria with tests, plus screenshots for UI work.

### G3: Integration
Connect everything and verify the full loop on real devices:
- alarm → recital or lesson → server settlement → Home → companion reaction → analytics
- the same loop offline, with permissions denied, after a reboot, across a time-zone change, and retried twice

**Exit:** the loop works end to end on at least one Android and one iOS device, with no duplicate rewards.

### G4: Release candidate
- Run the full release test matrix from the playbook:
  - alarm: killed app, reboot, offline, DST, snooze, safe stop, mic denied, audio interruption
  - scoring edge cases
  - duplicate retries
  - free access everywhere; existing subscribers unaffected
  - accessibility and small screens
- Founder signs off on content and assets.
- Internal testers, then a staged rollout. **App Store and Google Play submission only with founder approval.**

**Release blockers:**
- an alarm that fails to ring or can't be stopped
- data loss
- reward corruption
- a privacy or auth breach
- unapproved Scripture content
- misleading billing

## 3. Who does what

Claude coordinates as **A0**. Each workstream runs as its own Claude session in its own git worktree, and opens small pull requests that A0 reviews and merges (D-010).

| Role | Owns | Active in |
|---|---|---|
| A0 Lead (Claude, this session) | Plan, decision log, contracts, tickets, reviews and merges, founder check-ins | All |
| A1 Backend / data | **Only author of database migrations.** RLS, reward settlement, streak and XP logic, generated types, fixtures | G0–G3 |
| A2 Learning / content | Exercise engine, scheduler, recital scoring, confession flow, content loading | G2–G3 |
| A3 Native alarm | Android Kotlin and iOS AlarmKit code, safe stop, snooze, offline cache, occurrence IDs | G0–G3 |
| A4 Companion | Dove state machine, flight (adventure) engine, story milestones, placeholder art | G2–G3 |
| A5 Frontend | Navigation, design tokens, Home, onboarding, shared components, accessibility, i18n | G1–G3 |
| A7 Analytics / access | Event pipeline; the access switch (all free for now, D-011); keep RevenueCat wired but dormant. Access never blocks the alarm | G2–G3 |
| A8 QA / release | Independent testing, device matrix, regression and security checks, release checklist | G3–G4 (writes tests from G1) |
| A6 Social | Friends and Flocks | Not until P1 |

**Working rules:**
- One owner per area:
  - schema: A1
  - native alarm code: A3
  - navigation and tokens: A5
- At most three or four workstreams run at once, to keep reviews manageable.
- Every ticket records:
  - an ID and owner
  - scope and non-goals
  - dependencies
  - acceptance criteria
  - handoff evidence: PR, test commands with results, screenshots
- "Done" means tests pass, typecheck is clean, failure and offline states are handled and nothing is left that blocks release. No result is reported without evidence.
- Agents make reversible choices themselves and record them. Only consequential decisions go to the founder, written as options with a recommendation.

## 4. Rules every agent follows

1. **Scripture:** World English Bible (`engwebp`) text from the seeded database only. Never generated, paraphrased or written from memory (D-008). Confessions are always labeled as paraphrase.
2. **Alarm safety:**
   - A ringing alarm can always be stopped, whether offline, logged out, on an expired subscription or with the microphone denied.
   - Paywalls and onboarding never sit in front of a ringing alarm.
3. **Translation-ready:** no hard-coded user-facing text, content stored per locale, times stored in UTC plus the user's time zone, no text in images or Rive files (D-009).
4. **Placeholders:** use clearly marked placeholder art behind the final interfaces (D-004).
5. **Backend:** work only on the new Supabase project. The old project is never touched (D-001, D-010).
6. **Rewards:** settled on the server and counted once per activity. Progress the client shows comes from the server, not from local guesses.
7. **Privacy:** no voice recordings or personal content in logs or analytics.
8. **Story boundaries (D-017):**
   - The dove is an ordinary animal: never the Holy Spirit, a prophet or God speaking to the user.
   - Story text is fiction inspired by Genesis 8 and is kept visibly separate from Scripture.
   - Flood imagery is gentle; the story starts as the waters recede.
   - A missed day never harms, strands or saddens the dove: the story pauses and resumes.
   - The story never gates Scripture activities or the alarm.

## 5. Known bugs and where they get fixed

| Bug in the current app | Fixed by | Stage |
|---|---|---|
| Android: a ringing alarm can be trapped behind the paywall | A3 + A5 (alarm route exempt from gating) | G2, verified G3 |
| Android: offline cold start leaves the alarm unstoppable | A3 (native stop path and offline cache) | G2 |
| Sound stops before the recital; no snooze despite the "Snooze Protection" copy | A3 + A2 | G2 |
| Recital and photo checks need the network | A2 (offline fallback, sync later) | G2 |
| Verse text generated by AI | A1 (seeded WEB data) + A2 | G1–G2 |
| Insights show more than 100% (success defaults to true, failures not stored, test alarms counted) | A1 + A2 | G1–G2 |
| Bag-of-words scoring, single 0.70 threshold | A2 (word-order-aware scoring) | G2 |
| Two streak writers racing, UTC dates | A1 (single server writer, local day) | G1–G2 |
| No core-loop analytics | A7 | G1–G2 |

## 6. What the founder is asked for, and when

| Input | Needed by | Blocks |
|---|---|---|
| Approve this plan | Before G0 | Everything |
| Review the Unit 1 draft | End of G2 | Publishing Unit 1 only (built as a fixture meanwhile) |
| 10–20 example confessions, or approve drafts by Claude, plus who reviews theology | End of G2 | Publishing confessions |
| Brand voice for the dove and app copy (users name their own dove, D-012, D-017) | G2 | Final text (placeholders until then) |
| Free/premium split, trial and pricing (deferred, D-011); plan for existing subscribers | Before premium is enabled / before live users migrate | Not Release 1 build work |
| 5–10 testers | G3 | Device and first-use testing |
| Master dove design and rig, Ark and nest scene art, app icon | Before G4 | Release (not the build) |
| Store listing, submission and rollout approval | G4 | Release |

## 7. First steps once approved

1. **A0:** create the ticket backlog for G0 and G1 in `docs/product/backlog/` ([G0.md](backlog/G0.md), [G1.md](backlog/G1.md)).
2. **A1:** finish the new project's setup: `feature_flags`, advisor fixes, secrets, auth.
3. **A3:** reproduce both Android stop-path bugs on a device and get dev builds working.
4. **A0 + A5:** add CI and the i18n setup.
5. **A0:** draft the G1 contracts for founder visibility, starting with the content schema and reward settlement.
