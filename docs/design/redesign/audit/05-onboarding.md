# Redesign audit 05: Onboarding (29 Figma pages)

Figma file `XWm4FNdJxwVt4VG5vo8oeV`, pages "Onboarding 01" to "Onboarding 29". Audited 2026-12-11, read-only
(no Figma edits, no repo changes besides this file).

> **Coverage warning.** The Figma MCP hit the Education-plan rate limit after 18 pages. Pages **01 to 18 were
> read in full** (layer tree plus the "Implementation" note card on each page). Pages **19 to 29 could not be
> read** (metadata and screenshot both refused). For those, only the page id and the name from the brief are
> known. Their rows below are marked **UNREAD** and need a second pass once the limit resets. Nothing in this
> file about 19 to 29 is taken from the design.

## How each page is built (shared across 01 to 18)

- One 390 x 844 iPhone frame per page, with an "Implementation / <name>" note card beside it. That card holds the
  designer's rules (summarized per step below). Extra state frames sit to the right where drawn (11, 14).
- **Chrome:** iOS status bar; back chevron (layer named "Back to Confess" on every page, a copy-paste name);
  **6 chapter segments** ("Chapter 1 to 6") with a chapter caption ("01 / Your story", "02 / Meet your dove",
  "03 / First Scripture", "04 / Your progress", "05 / Tomorrow morning"; chapter 06 not seen, it must be in
  19 to 29). Home indicator.
- **Footer:** one 3D primary button (label in caps, a 6 px "Depth" strip under it) at y 734, and one text link
  under it at y 803 (skip or secondary path).
- **Companion row:** Olive (the dove) at 112 px left or right, with a speech bubble ("Olive dialogue" or "Olive
  says") and a tail. Olive images used: `dovewaving.png`, `dove-front-facing-wings-closed-sleepy.png`,
  `dove-front-facing-wings-closed-curios.png` (sic), "Original Olive", "Original Olive / celebrating",
  "Original Olive / standing pose". Celebration stars ("Original celebration star") around big reveals.
- **ChoiceRow:** 342 x 80 (or 88) card: 48 px "Activity icon" tile + 26 px icon (alarm, book, mic, flame, leaf),
  title, subtitle, 24 px radio ellipse with a check mark when selected. Matches the existing
  `features/onboarding/ChoiceRow.tsx` closely.
- **Generated illustrations** (vector groups named "Generated illustration"): sunrise and open Bible (01),
  miniature Ark on waves (06), nest (07), Wake / Memorize / Confess spot art (09), Scripture and Confession card
  icons (13), mic (14), "Read and confirm" art (14b), oversized golden flame (16), alarm clock (18).

## Per-step audit

Data capture uses these targets: **draft** = `features/onboarding/draft.ts` (`@bible_wake_onboarding_v2`,
AsyncStorage, survives relaunch); **server** = the new Supabase project.

### 01 Welcome (144:68)
- **Frame:** 01 / Welcome. One state. Olive celebrating over a sunrise + open Bible spot art; "BIBLE WAKE",
  "Wake with the Word.", "Start with Scripture. Carry it with you all day." Primary GET STARTED; link "I already
  have an account". No chapter bar, no back.
- **Note:** character-led welcome, **no Ark backdrop**, new spot art and original Olive. Existing accounts sign
  in. No premium.
- **Data:** none (sign-in path sets `draft.returning`).
- **Maps to:** `onboarding.welcome` (welcome.tsx + SignInSheet). Visual change: the current screen uses the Ark
  scene placeholder. **Flag:** "no Ark backdrop" departs from DESIGN_DIRECTION §4.2 step 1 and D-018 (Ark
  story). Founder call.

### 02 Your reason (144:2)
- **Frame:** "What brings you here?" Single-select look (one check shown): Start mornings with God / Know
  Scripture by heart / Speak the Word daily / Build consistency. Olive: "Let's find your reason to grow!".
  CONTINUE; "Skip for now".
- **Note:** optional goal; personalizes copy and routine emphasis, **not theological judgment or a spiritual
  score**.
- **Data:** `reason` (one of 4, or skipped). No field exists in the draft or the new schema (see Conflicts 8).
- **Maps to:** partly `onboarding.pillars` (wake / memorize / confess map to the first three options), but the
  current step is **multi-select, required (at least one), no skip**, and drives `saveChosenPillars`. Option 4
  ("Build consistency") has no pillar. Decide whether 02 replaces Pillars or is new.

### 03 Morning obstacles (144:96)
- **Frame:** "What gets in the way?" I hit snooze / I reach for my phone / I forget to read Scripture / Nothing
  in particular. Sleepy dove: "Mornings can be hard. I get it!". CONTINUE; "Skip for now".
- **Note:** retained from the **current (legacy) app**; must not guarantee waking or invent efficacy stats.
- **Data:** `obstacle`. Not in the v2 draft. Legacy app wrote quiz answers to AsyncStorage `onboarding_answers`
  and `services/onboardingSync.ts` upserts them into `public.onboarding_answers` (JSONB) on sign-in; the table
  exists in the new project (empty, docs/contracts/ids.md) but the v2 flow never writes it.
- **Maps to:** **new** (legacy 30-step flow had it; v2 dropped it).

### 04 Scripture familiarity (144:161)
- **Frame:** "How well do you know Scripture?" I'm just getting started / I know a few verses / I memorize
  regularly. Curious dove: "Everyone starts somewhere!". CONTINUE; "Skip for now".
- **Note:** self-report only, **not a mastery assessment**. Everyone begins Foundations; it adjusts
  **scaffolding, not entitlement**.
- **Data:** `familiarity`. No field anywhere. "Adjust scaffolding" implies the lesson engine reads it, which is
  a **new product rule** (Conflicts 8).
- **Maps to:** **new**.

### 05 Bible translation (144:218)
- **Frame:** "Choose your translation." King James Version (KJV, shown selected) / World English Bible (WEB) /
  Not sure yet ("Use the recommended version"). "Change this anytime in Settings." CONTINUE; "Choose later".
- **Note:** only supported licensed translations appear; KJV/WEB are sample; use canon text and stable
  version ids.
- **Data:** `bible_edition_id` (ids.md: `users.preferred_translation` becomes `bible_edition_id`, default
  `engwebp`).
- **Maps to:** **new**. **Direct conflict with D-008** (WEB `engwebp` only at launch; D-002 KJV-only was
  superseded). See Conflicts 1.

### 06 Beyond the horizon (144:266)
- **Frame:** Olive standing: "I'm looking for a place to call home." Spot art of a miniature Ark on waves.
  "Every journey starts somewhere." / "Inspired by the dove Noah sent out in Genesis 8. Together, we'll explore
  one day at a time." LET'S BEGIN; "Skip story". Chapter caption reads "02 / Your story" in the frame but the
  note card says "02 / Meet your dove" (copy mismatch).
- **Note:** story told by Olive, not a full-bleed Ark scene; Genesis 8:6-12 inspiration; no mandatory
  animation.
- **Data:** none.
- **Maps to:** **new** as a screen (the story framing lives in today's Welcome copy / Ark scene).

### 07 Meet your dove (145:88)
- **Frame:** "Meet your little companion!" Large celebrating Olive over a nest spot art, lavender rings, stars.
  "Hi! I'll grow alongside you." / "Your Scripture practice powers our journey." MEET MY DOVE; "Skip
  animation".
- **Note:** large reveal on lavender; reuse celebrating Olive; **no forced animation or waiting**.
- **Data:** none.
- **Maps to:** `onboarding.meetCompanion`. Today the button is disabled until the Rive arrival ends (or 4 s);
  the design wants a skip link and no wait. **Flag:** a nest here, while D-018 says the nest comes after land is
  found (Ark deck first).

### 08 Name your dove (145:2)
- **Frame:** Olive: "What will you call me?" "Give me a name." / "This is your companion for the journey."
  Field "DOVE NAME" prefilled "Olive"; "A few ideas" chips Olive / Hope / Pip; "You can change the name
  anytime." Primary "MEET OLIVE" (label follows the name); link "Use suggested name".
- **Note:** inline dialogue, editable name, optional chips, one companion, rename later.
- **Data:** `companionName`, `companionNameChosenAtUtc` (draft) then `set_companion_name` RPC at finish.
- **Maps to:** `onboarding.nameCompanion`. Changes: three static chips instead of a Shuffle chip; a prefilled
  default and "Use suggested name" (today the field starts empty and Continue is disabled). Chips must come from
  i18n (`onboarding.nameCompanion.suggestions`), not hard-coded. No error state drawn (empty, too long,
  rejected name).

### 09 Your daily rhythm (145:39)
- **Frame:** Olive: "We'll grow in three simple ways!" Three colored panels: 01 WAKE "Start with Scripture",
  02 MEMORIZE "Keep the Word in your heart", 03 CONFESS "Speak biblical truth", each with spot art. TRY MY
  FIRST SCRIPTURE; "Skip to alarm setup".
- **Note:** use actual habit names; understandable without motion.
- **Data:** none.
- **Maps to:** informational version of `onboarding.pillars` (no selection). "Skip to alarm setup" jumps over
  10 to 17 (first lesson, confession, milestone, streak). That skip path must award nothing (Conflicts 4).

### 10 First memorization: read (145:124)
- **Frame:** Olive: "Ready? Let's learn just one verse." "Keep this close." Scripture card "PSALM 23:1 · KJV",
  "The LORD is my shepherd; I shall not want." Tip "Read it slowly". I'M READY; "Choose another passage".
- **Note:** use the translation chosen in 05; example is KJV; alternate verse changes all later content.
- **Data:** chosen passage id (if "Choose another passage" is kept).
- **Maps to:** `onboarding.firstLesson` (start). **Flags:** (a) KJV text and label conflict with D-008; (b) the
  first passage today is Unit 1's first passage (`orderedPassages(bundle)[0]`, the reviewed foundational unit,
  D-005), not Psalm 23:1; (c) "Choose another passage" has no picker drawn and the passage list is not designed.

### 11 First memorization: recall (145:164), with state 02 Recall: try again (148:428)
- **Frames:** (1) Olive: "Can you remember the missing word?" Cloze "The LORD is my _______; I shall not want."
  Choices shepherd (selected) / strength / shelter. CHECK ANSWER; "Show me the verse". (2) Try again: Olive
  "Almost! A shepherd cares for sheep."; "strength" marked x; TRY AGAIN.
- **Note:** one guided retrieval; correct gives immediate feedback; incorrect gives a gentle hint and retry;
  **not independent mastery**.
- **Data:** attempt result, which feeds lesson settlement.
- **Maps to:** `onboarding.firstLesson` (LessonFlow `brief`). Today's lesson uses word tiles and a bottom-sheet
  feedback (DESIGN_DIRECTION §4.3: no red x, "Not quite, here it is"). The drawn x mark and the 3-option
  multiple choice differ from §4.3. The distractors (strength, shelter) are authored content and need review.
  "Show me the verse" path: does it still settle as practice? Not specified.

### 12 First memorization: feedback (145:210)
- **Frame:** "YES!" large celebrating Olive, "You remembered it!" / "The first step toward keeping Scripture in
  your heart." Card: check, "shepherd", "Guided practice complete". CONTINUE; "Practice again".
- **Note:** green success; not independent mastery; **reward canonical practice only**.
- **Data:** none new; the lesson settles through the settlement queue (first-lesson.tsx: queued until a
  session exists).
- **Maps to:** end of `onboarding.firstLesson`. No XP or mastery number shown, which matches the rule "no local
  guess at XP or streak" (reward-settlement.ts rule 6). Keep it that way.

### 13 First confession: Scripture and declaration (146:2)
- **Frame:** Olive: "Now let's speak what we believe." Card "ORIGINAL SCRIPTURE / PSALM 23:1 · KJV" with the
  verse; card "MY CONFESSION": "The Lord is my shepherd. I trust Him to care for me." / "A first-person
  declaration based on Scripture." TRY MY CONFESSION; "Skip for now".
- **Note:** Scripture and curated confession clearly separate; **no generated Scripture**.
- **Data:** none.
- **Maps to:** `onboarding.firstConfession` (ConfessionBody). Confession copy must come from the reviewed unit,
  not the sample line. Skip must award nothing.

### 14 First confession: recital (146:42), with state 02 Microphone permission unavailable (146:79)
- **Frames:** (1) "SPEAK THIS CONFESSION" card; big mic art; "Tap to speak" / "Microphone access is requested
  when you start." START RECITAL; "Read and confirm instead". (2) Mic unavailable: big Olive, "You can still
  practice." / "Read the confession and confirm when finished." card "Read and confirm / No microphone
  required." READ AND CONFIRM; "Open device settings".
- **Note:** tap starts a **contextual mic permission**; voice matching checks spoken text, not sincerity;
  denied or inaccessible goes to read/confirm; never claim verified spoken completion if not verified; no raw
  voice kept unless separately approved.
- **Data:** confession `mode` (`spoken` verified vs `read`), mic permission result.
- **Maps to:** `onboarding.firstConfession`. Today the step records `mode: "read"` only and never asks for the
  mic. Adding a spoken recital here is **new** (and a new permission ask inside onboarding). The listening /
  recognizing / partial-match states are **not drawn**.

### 15 First milestone (146:112)
- **Frame:** no back, no chapter bar. "YOUR FIRST WIN", huge celebrating Olive, "You did it!" / "Your first
  moments in the Word." Tiles: "1 Memory practice", "1 Confession". KEEP MY STREAK GOING; link "Continue".
- **Note:** flows straight into the streak; **no discovery reward in onboarding**; show only activities
  actually done; adapt if a practice was skipped.
- **Data:** none captured; counts must come from settlement.
- **Maps to:** `onboarding.results`. **Flags:** (a) "no discovery reward in onboarding" contradicts the current
  step 9 `introFlight` (first keepsake, `intro_claimed` milestone; D-018/D-019, DESIGN_DIRECTION §4.2 step 9);
  (b) today Results deliberately shows **no numbers** until settlement reports them; the "1" tiles are fine
  only if they reflect settled or at least confirmed-completed activities (Conflicts 7). Skipped-both state is
  not drawn.

### 16 Your first streak (146:191)
- **Frame:** bubble "Can we do this again tomorrow?", oversized golden flame + Olive, huge "1" "day streak",
  weekday strip Mo to Su with Mo checked. I'M COMMITTED; "Continue".
- **Note:** Duolingo-like scale; weekday labels and the active day reflect **actual local dates**; show only if
  an eligible activity happened; commitment optional; **no lost-progress threat**.
- **Data:** none captured ("I'M COMMITTED" has no stated effect).
- **Maps to:** **new**. Streak comes from `streak-rules.ts` / settlement `StreakState`. Before sign-in the
  activities are only queued, so there is no server streak yet (Conflicts 7). Week start (Mo first) must follow
  locale (D-009). Streak colour must be the orange (D-023) not green.

### 17 Your first week (146:249)
- **Frame:** Olive: "Look what a little each day can add up to!" "Your first 7 days" / "One Scripture-active
  day at a time." Bar chart D1 to D7 (cumulative 1 to 7, D1 green), "Day 1 complete · Days 2-7 are goals".
  Row "Wake · Memorize · Confess / Small steps, not a prediction." BUILD MY MORNING ROUTINE; "Skip plan
  preview".
- **Note:** editable data bars; first bar green only if completed; future bars are plans, not predictions.
- **Data:** none.
- **Maps to:** **new**.

### 18 How Scripture alarms work (147:2)
- **Frame:** chapter "05 / Tomorrow morning". Olive: "Let's make tomorrow's first moment count." Alarm hero
  art, "6:30", "AM · SCRIPTURE ALARM". "Wake. Recite. Begin." / "Your alarm leads you straight into Scripture.
  You can always stop it." SET MY ALARM; "Set it up later".
- **Note:** native alarm followed by **optional** checks and recital; no promise of guaranteed waking; never
  disable emergency dismissal.
- **Data:** none (or `alarm: null` on "Set it up later").
- **Maps to:** intro half of `onboarding.alarm`. "Set it up later" = today's "Not now" (skips alarm and its
  permission). Copy "Wake. Recite. Begin." must not imply the recital is required (D-003, D-024). iOS < 26
  (D-016: no alarms) needs a variant: not drawn.

### 19 to 23 (147:45, 147:92, 147:150, 147:200, 147:252) — UNREAD
Names unknown. By the chapter order these are most likely alarm time/days, alarm permission and notifications
(today's `onboarding.alarm`, `alarmPermission`, `notifications`), but **this is a guess** and must be checked.

### 24 Test your alarm (148:2) — UNREAD
Name from the brief. **New** (no test step today). Must never award progress (Conflicts 2). Must never open a
ringing screen in a web preview (it plays out loud).

### 25 Your commitment, symbolic fingerprint hold (148:74) — UNREAD
Name from the brief. **New.** A press-and-hold "commitment" ritual. Must stay optional, award nothing, and not
read as a promise the app enforces. Do not reuse the alarm's press-and-hold Stop gesture style if that could
teach a confusing pattern (DESIGN_DIRECTION: Stop uses press-and-hold about 1 s).

### 26 (148:187) — UNREAD
Name unknown.

### 27 Sign up / sign in (148:224) — UNREAD
Name from the brief. Maps to the account step that today is implicit: the finish makes an **anonymous**
identity (finish.ts), sign-in is only offered on Welcome (SignInSheet). Placing a sign-up wall at 27 is fine
under "no account wall before the dove is named" (§4.2) but it must keep an anonymous / "later" path.

### 28 Plan ready (148:331) — UNREAD
Name from the brief. **New.** Likely a summary of reason/obstacle/alarm. If it shows a plan derived from 02 to 04
answers, that is a new product rule (Conflicts 8). Must not be a paywall or trial offer (Conflicts 3).

### 29 Home handoff (148:144) — UNREAD
Name from the brief. Maps to the finish (`useFinishOnboarding`: identity, alarm created once,
`startFreeTrial` + `completeOnboarding`, companion name RPC, then the root gate opens Home). The finishing
and failed-with-retry states exist in code; check whether they are drawn.

## Step order: new design vs current flow

Current = `ONBOARDING_STEPS` in `artifacts/mobile/lib/contracts/navigation.ts` (12 steps).

| # | Figma step | Current step it replaces / extends | Status |
|---|---|---|---|
| 01 | Welcome | 1 `onboarding.welcome` | restyle (drops Ark scene) |
| 02 | Your reason | 2 `onboarding.pillars` (partly) | changed: single-select, skippable, 4th option |
| 03 | Morning obstacles | — (legacy quiz) | new |
| 04 | Scripture familiarity | — | new |
| 05 | Bible translation | — | new, conflicts D-008 |
| 06 | Beyond the horizon (story) | (Welcome copy / Ark scene) | new screen |
| 07 | Meet your dove | 3 `onboarding.meetCompanion` | restyle, no wait |
| 08 | Name your dove | 4 `onboarding.nameCompanion` | restyle, chips, default name |
| — | *(none)* | 5 `onboarding.yourName` | **dropped in 01 to 18**; maybe in 19 to 29 (unread) |
| 09 | Your daily rhythm | 2 `onboarding.pillars` (info part) | new info screen |
| 10 | First memorization: read | 6 `onboarding.firstLesson` | changed format |
| 11 | First memorization: recall (+ try again) | 6 `onboarding.firstLesson` | changed format |
| 12 | First memorization: feedback | 6 `onboarding.firstLesson` | changed |
| 13 | First confession: Scripture + declaration | 7 `onboarding.firstConfession` | restyle |
| 14 | First confession: recital (+ mic denied) | 7 `onboarding.firstConfession` | new spoken mode + mic ask |
| 15 | First milestone | 8 `onboarding.results` | changed (shows counts) |
| — | *(none)* | 9 `onboarding.introFlight` (first keepsake, `intro_claimed`) | **removed** ("no discovery reward in onboarding") |
| 16 | Your first streak | — | new |
| 17 | Your first week | — | new |
| 18 | How Scripture alarms work | 10 `onboarding.alarm` (intro) | new intro screen |
| 19-23 | UNREAD (likely alarm time, permission, notifications) | 10 `alarm`, 11 `alarmPermission`, 12 `notifications` | unverified |
| 24 | Test your alarm | — | new |
| 25 | Your commitment (fingerprint hold) | — | new |
| 26 | UNREAD | ? | unverified |
| 27 | Sign up / sign in | (anonymous identity inside finish.ts; SignInSheet on Welcome) | new screen |
| 28 | Plan ready | — | new |
| 29 | Home handoff | finish in 12 `notifications` | changed |

Contract impact: `ONBOARDING_STEPS`, the screen registry in navigation.ts, `stepCompletedEvent`'s `step_index`
(funnel indices shift), the `lastStep` resume key, and the returning-user short path (today: meet, name, intro
flight, then Home; the intro flight no longer exists in this design) all need updating by their owners.

## Conflicts to flag

1. **Bible translation vs WEB only (D-008).** Step 05 offers KJV and WEB and the sample content in 10 to 13 is
   KJV ("PSALM 23:1 · KJV", "The LORD is my shepherd; I shall not want."). D-008 makes `engwebp` the only
   launch edition; D-002 (KJV) is superseded. Also "World English Bible" may only label the unaltered text
   (D-008 note). Options for the founder: drop step 05 at launch, or show it with one option (pointless), or
   record a new decision adding KJV (needs seeding, edition ids per verse, i18n). Until then all Scripture in
   these screens must render WEB `engwebp` from the content bundle.
2. **A test alarm must never award progress.** Step 24 (unread) must not settle as an alarm occurrence:
   reward-settlement.ts says only *scheduled* occurrences earn the alarm reward and keep the streak. A test ring
   must use a non-scheduled type, never reach settlement, and still have the always-working Stop (D-024, D-027).
   It also must not appear in previews that play sound.
3. **No paywall in onboarding.** None drawn in 01 to 18, and Welcome's note says "no premium". D-011:
   everything free. finish.ts still calls `startFreeTrial()` as a gate mechanism; that must stay invisible.
   Check 28 "Plan ready" and 29 (unread) for any trial or price UI.
4. **Skipped activities award nothing.** Skip links exist on 02 to 05, 06 ("Skip story"), 07 ("Skip
   animation"), 09 ("Skip to alarm setup", jumps over both activities), 13 ("Skip for now"), 15/16
   ("Continue"), 17 ("Skip plan preview"). 15's note asks to "adapt if the user skipped", but no skipped-state
   frames are drawn for 15, 16 or 17. Required: a 15 variant with one or zero tiles, and 16/17 hidden when
   nothing eligible happened (16's note says so). "Show me the verse" (11) and "Read and confirm instead" (14)
   need a stated reward rule (read-confirm is today's `mode: "read"` and does settle).
5. **Contextual permission asks.** Mic: asked at "Tap to speak" with a denied state (good). Alarm: 18 says
   SET MY ALARM; the permission screen should be right after the time choice, only if an alarm was chosen
   (today's rule). Notifications: today asked last with a preview; position unverified (19 to 23). "Open
   device settings" on 14b needs a return path.
6. **Resume after interruption.** Today `draft.lastStep` resumes at the last screen. The design adds ~17
   screens and multi-screen steps (10 to 12, 13 to 14) with no defined resume points: where does a user land
   if killed mid-recall or mid-recital? Is the chapter bar restored? Not drawn or noted.
7. **First milestone / streak must come from real settlement.** 15 shows "1 / 1", 16 shows "1 day streak" with
   Monday checked, 17 colours D1 green. Before sign-in, lessons and confessions are only queued (first-lesson
   / first-confession comments); the client must never show a local guess at XP or streak
   (reward-settlement.ts rule 6). Needs: identity created earlier (before 15) so the queue can settle, a
   pending state while settling, and an offline state. The weekday must be the user's local date, the week
   start locale-aware, and the flame orange (D-023).
8. **Reason / obstacles / familiarity answers: where stored and used.** No field exists in the v2 draft or the
   new contracts. The only home is the legacy `public.onboarding_answers` (JSONB per user, RLS own-row) and
   `services/onboardingSync.ts`, which the v2 flow never writes. The notes give uses that are **new product
   rules not decided anywhere**: 02 "personalizes copy and routine emphasis", 04 "adjust scaffolding" of
   lessons, 03 kept only as a question. Founder needs to decide: store or not (privacy, analytics is on hold
   D-026), which features read them, and that none of them gate content or score faith (02's and 04's notes
   already forbid that). Also decide how 02 relates to `saveChosenPillars` (Home emphasis today).
9. **Story / world direction.** 01 "no Ark backdrop", 06 "not a full-bleed Ark scene", 07 nest, and 15 "no
   discovery reward" plus no intro flight step all depart from D-017/D-018/D-019 and DESIGN_DIRECTION §4.2
   (Ark deck, intro flight with first keepsake, `intro_claimed`). Founder decision needed before code.
10. **Your-name step dropped** (at least in 01 to 18): `draft.userName` and the `display_name` write would go
    unused. Confirm.
11. **Lesson format** (10 to 12): multiple-choice cloze with a red x differs from §4.3 (word tiles, soft clay
    miss sheet, no red x). Distractor words are new authored content needing review.

## Not drawn (in the 18 pages read)

- Permission denied for **alarms** and **notifications** (only mic denied is drawn).
- Alarm **scheduling failed** (finish.ts stops with a retry on Android) and iOS < 26 "alarms unavailable" (D-016).
- **Offline** anywhere (settlement queued, sign-in impossible, content missing).
- **Sign-in / sign-up errors**, anonymous sign-in timeout (finish.ts waits 15 s then offers retry), and the
  finishing / failed-with-retry screen (may be in 27 or 29, unread).
- **Returning user** short path (sign in on Welcome, then which screens; alarms never reset).
- Name validation errors on 08.
- Recital listening / recognizing / partial match / retry states on 14.
- Skipped-activity variants of 15, 16, 17.
- Passage picker for "Choose another passage" (10).
- Dark mode, large text, long dove names in "MEET OLIVE" and bubbles, other locales (D-009).

## Source files checked

- `artifacts/mobile/lib/contracts/navigation.ts` (ONBOARDING_STEPS)
- `artifacts/mobile/app/onboarding/*.tsx`
- `artifacts/mobile/features/onboarding/draft.ts`, `finish.ts`
- `artifacts/mobile/lib/onboarding/events.ts`
- `artifacts/mobile/lib/contracts/reward-settlement.ts`, `flight.ts`
- `artifacts/mobile/services/onboardingSync.ts`, `supabase/migrations/001_schema.sql` (onboarding_answers)
- `docs/product/DECISIONS.md`, `docs/design/DESIGN_DIRECTION.md` §4.2, `docs/contracts/ids.md`
