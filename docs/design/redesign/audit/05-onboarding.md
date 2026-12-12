# Redesign audit 05: Onboarding (29 Figma pages)

Figma file `XWm4FNdJxwVt4VG5vo8oeV`, pages "Onboarding 01" to "Onboarding 29". Audited 2026-12-11, read-only
(no Figma edits, no repo changes besides this file).

> **Coverage.** Pages **01 to 18** were read through the Figma MCP (layer tree plus the "Implementation" note
> card). The MCP then hit the rate limit, so pages **19 to 29** were read on 2026-12-11 from the private PNG
> export (`docs/private/figma-export/109 Onboarding 19 ...` to `119 Onboarding 29 ...`, never committed): every
> state frame plus the "Implementation" note frame. For 19 to 29 there is no layer tree, so component names
> and sizes there are read from the pictures, not from layer names. Decisions D-028 to D-033 (2026-12-11) are
> taken into account below.

## How each page is built (shared across 01 to 18)

- One 390 x 844 iPhone frame per page, with an "Implementation / <name>" note card beside it. That card holds the
  designer's rules (summarized per step below). Extra state frames sit to the right where drawn (11, 14).
- **Chrome:** iOS status bar; back chevron (layer named "Back to Confess" on every page, a copy-paste name);
  **6 chapter segments** ("Chapter 1 to 6") with a chapter caption ("01 / Your story", "02 / Meet your dove",
  "03 / First Scripture", "04 / Your progress", "05 / Tomorrow morning" (18 to 24), "06 / Make it yours" (25
  to 27); 28 and 29 have no chapter bar and no back). Home indicator.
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
  locale (D-009). Streak colour must be the streak orange `#E57C06` (D-030, which supersedes D-023), not green.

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

### 19 Wake-up time (147:45)
- **Frame:** chapter "05 / Tomorrow morning". Olive (side pose, olive sprig): "What time shall we get up?" "Set
  your alarm time." / "Make it realistic for your morning." Wheel-style picker card (hour / minute in 5-minute
  steps / AM-PM), caption "Local device time"; summary line "Tomorrow · 6:30 AM". Primary label follows the
  value, "USE 6:30 AM"; link "Skip alarm setup". One state.
- **Note:** native local time picker, 12/24 h from the locale; compute the **next actual eligible occurrence**
  with DST; the time is a **draft until scheduling is confirmed**.
- **Components:** chapter bar, companion row, new TimeWheel card, 3D primary with dynamic label, text link.
- **Data:** `draft.alarm.hour/minute/isPM` (already in the draft, `AlarmDraft`), created once at the finish
  through the alarm store (finish.ts). Nothing goes to the server here.
- **Maps to:** time half of `onboarding.alarm` (today: +/- steppers for hour and 5 minutes). "Skip alarm setup"
  = today's "Not now" (`alarm: null`), which must jump past 20 to 24 (days, mode, checks, permission, test) to
  25. **Flags:** "Tomorrow" is hard-coded but the next occurrence depends on the days chosen in 20 (with the
  weekday default, on a Friday evening the next ring is Monday); the label must come from the next-occurrence
  calculation, not copy. A 24 h locale has no AM/PM column (not drawn). Two skip links in a row (18 "Set it up
  later", 19 "Skip alarm setup") do the same thing.

### 20 Repeat days (147:92)
- **Frame:** Olive: "Which days work best for you?" "Choose your days." / "Pick the days your alarm should
  repeat." Card "WEEKLY REPEAT" with seven day tiles M to S (Mon to Fri selected), summary card with alarm clock
  art "Weekdays · 6:30 AM / Monday through Friday". CONTINUE; link "Use every day".
- **Note:** the selected weekdays are illustrative; support **no repeat / one-time** and all days; next
  occurrence must reflect the current time.
- **Components:** new DayTile row (7 x 82 px tiles in a tinted card), alarm summary card, ChoiceRow-like icon.
- **Data:** `draft.alarm.days` (Sunday-first array in the draft; the frame is Monday-first, so the display order
  must follow the locale, D-009).
- **Maps to:** days half of `onboarding.alarm`. **Flags:** today Continue is disabled with no day selected; the
  note wants one-time (no days), which the alarm store supports as `scheduleType` other than `scheduled`, but the
  finish always creates `scheduleType: "scheduled"`. One-time state, the summary for custom sets ("Mon, Wed,
  Sat") and "Every day" summary are not drawn. Summary text must be built by i18n, not concatenated.

### 21 Recital mode (147:150)
- **Frame:** no Olive. "Make the Word your first words." / "Choose how you want to recite when your alarm rings."
  Two large choice cards: **Declare** "Read the Scripture aloud." (mic art, green, selected) and **Memorize**
  "Recall from memory. Hints are available." (book art, purple). Card "YOUR FIRST PASSAGE / Psalm 23:1 / Use the
  verse you just practiced." Primary "USE DECLARE" (follows the choice); link "Choose later".
- **Note:** **Declare is the default for the first alarm**; Memorize is independent recall with retry, hint or
  an explicit switch; keep an accessible fallback.
- **Components:** new large ModeCard (icon art, title, body, round check), passage summary card.
- **Data:** `verseMode` (`declare` | `memory`) on the alarm, plus the alarm's verse (the passage practised in
  10 to 12). New draft field needed (`AlarmDraft` has no mode).
- **Maps to:** **new step** (today the mode is fixed: finish.ts creates `verseMode: "memory"`). **Flags:**
  (a) the default must change to `declare` to match the note; (b) "Psalm 23:1" conflicts with the alarm verse
  today (Unit 1's first passage in WEB, `alarmVerse()` in finish.ts) and with D-008; (c) "when your alarm
  rings" must not imply the recital is needed to stop the alarm (D-003: rewarded, never enforced; D-024:
  native Stop always works); (d) "Choose later" should mean Declare, stated, not a blank mode.

### 22 Optional wake-up checks (147:200)
- **Frame:** Olive: "Need an extra nudge to get up?" "Make waking easier." / "Choose any optional checks before
  your recital." Three checkbox rows: **Typing** "Type a short phrase." (book icon, blue), **Math** "Solve a
  simple problem." (flame icon, amber), **Devotional** "Photograph a Bible passage." (leaf icon, green). "You
  can skip these or change them later." Primary "CONTINUE WITHOUT CHECKS"; link "Customize later".
- **Note:** multi-select; the **camera is requested only if a selected check uses it**; no pressure to enable;
  **preserve the emergency stop**.
- **Components:** CheckRow (ChoiceRow with a square checkbox), helper caption.
- **Data:** `wakeUpCheckTypes` (`typing` | `math` | `devotional`, lib/wakeUpChecks.ts) and
  `wakeUpChecksConfigured: true` on the alarm. New draft field needed.
- **Maps to:** **new in onboarding** (today checks are only set in the alarm editor). **Flags:** (a) D-024: an
  alarm with checks **keeps ringing until they are done** on Android; the screen never says so. The user must
  learn this before opting in, plus that the system Stop always works and that a failing check falls back to
  math, then an in-app Stop after 3 tries or 2 minutes (D-027). (b) On iOS the AlarmKit system Stop silences
  the sound before the app opens (ringing.tsx), so the checks run silently: copy must be platform-aware.
  (c) Devotional uploads the photo to the server for verification (services/devotionalService.ts): needs a
  privacy line and a contextual camera ask (at selection, never first at ring time). (d) The selected-state
  primary label ("CONTINUE") is not drawn. (e) Math uses a flame icon, the streak symbol (D-030 orange); pick
  another.

### 23 Alarm permission (147:252), with state 02 Alarm permission unavailable
- **Frames:** (1) large alarm clock art, "Let your alarm ring." / "Enable alarm access to schedule your
  Scripture morning." Card "WHY WE ASK / Bible Wake needs supported native alarm access. Device settings can
  affect reliability." ENABLE ALARM ACCESS; link "Set an alarm later". (2) Unavailable: Olive in a sun disc, "You
  can still grow." / "Alarm access is unavailable. You can continue or try device settings." Amber card "Use a
  backup alarm / Until scheduling is confirmed, use a reliable backup for important mornings." OPEN DEVICE
  SETTINGS; link "Continue without an alarm".
- **Note:** platform-specific permission and the **actual native schedule status**; prompt only after the user
  taps Enable; **denial never blocks onboarding**; offer a safe fallback and the test.
- **Components:** hero illustration disc, info card, warning card, 3D primary, link.
- **Data:** permission result (`permission_result` event, analytics on hold D-026); AlarmKit auth status
  persisted by `persistAlarmKitAuthStatus` (iOS). Draft keeps the alarm; the alarm is created at the finish.
- **Maps to:** `onboarding.alarmPermission` (requestAlarmPermission in features/onboarding/permissions.ts).
  The denied state is **new** (today "Not now" just goes on; Home's banner asks again). **Flags:** (a) iOS <
  26 (D-016) has no alarms at all: "try device settings" is wrong there; it needs an "alarms need iOS 26"
  variant, and 19 to 24 should be skipped entirely (not drawn). (b) On Android the alarm's permission **is the
  notification permission** (Android 13+), so 23 and 26 hit the same OS prompt; the 26 note "native alarm
  authorization remains separate" is false on Android. (c) "Open device settings" needs a return path that
  re-reads the status. (d) "Continue without an alarm" must set `alarm: null` (or keep the draft disabled) so
  28 shows the no-alarm state, and must skip 24.

### 24 Test your alarm (148:2), with state 02 Test result: confirmed
- **Frames:** (1) alarm clock art, "Try it now." / "Hear your alarm before relying on it tomorrow." Green card
  "Just a short test / Try the sound and recital flow. **No XP or streak credit is awarded.**" RUN A TEST ALARM;
  link "Skip test". (2) Celebrating Olive on mint, "Did you hear it?" / "Confirm the sound worked on this
  device." YES, I HEARD IT; secondary NO, TROUBLESHOOT; link "Skip confirmation". The ringing itself is not
  drawn.
- **Note:** optional; uses the **native supported alarm path**; explicit user start; result depends on user
  confirmation and observed status; **no reward**; failure routes to troubleshooting; a test does not guarantee
  future ringing.
- **Components:** hero disc, info card, two-button stack (3D primary + white secondary), link.
- **Data:** none persisted beyond an optional local "tested" flag. The ring must be an occurrence of
  `kind: "test"` (lib/alarm/ringingScreen.ts `isTestRing`); the server answers `test_alarm` in
  `NOT_REWARDED_REASONS` (reward-settlement.ts).
- **Maps to:** **new** (today only Settings has "Test Alarm", which routes to `/alarm/ringing` with
  `isTest=true`, a JS preview, not the native path). "NO, TROUBLESHOOT" can open the existing
  `components/TroubleshootSheet.tsx`. **Flags:** (a) the test must not count as a Scripture-active day, a
  streak day or a Journey day (D-031/D-033), not only "no XP"; (b) the alarm is only created at the finish
  today, so a native test before then needs a separate one-shot test schedule that is cancelled after;
  (c) the native Stop must work during the test (D-024) and the test must not use the alarm's wake-up checks
  unless the user asks, or the user is stuck in a ringing check on Android; (d) never open it in a web
  preview: it plays out loud; (e) the "Did you hear it?" screen uses the celebrating pose before the user has
  answered; a neutral pose fits better; the troubleshoot result screen is not drawn.

### 25 Your commitment (148:74), with state 02 Commitment: confirmed
- **Frames:** (1) chapter "06 / Make it yours" (first sighting of chapter 06; all six segments full). "Make a
  promise." / "Choose to begin each day with Scripture." Card "My first moments belong to the Word. / One day at
  a time." Large fingerprint button in concentric blue rings, "HOLD TO COMMIT" / "A symbolic gesture, not a
  biometric scan." Primary "COMMIT WITH A TAP INSTEAD"; link "Skip for now". (2) Confirmed: no chrome, amber
  "YOUR COMMITMENT", celebrating Olive in a sun disc, Baloo display "One day at a time." / "Your intention is
  set. Tomorrow is a fresh start." Card with green check "My first moments belong to the Word." CONTINUE.
- **Note:** hold about **1.5 s** with animated progress and gentle haptics; release resets; accessible tap
  alternative and skip; **symbolic fingerprint icon only: no biometric collection or authentication, no
  signature storage, no spiritual pressure**.
- **Components:** new HoldButton (progress ring, haptics), statement card, celebration layout.
- **Data:** none required. At most a local flag that the screen was seen; no server field, no reward.
- **Maps to:** **new**. **Flags:** (a) must never call LocalAuthentication / Face ID / Touch ID, and the icon
  must not look like a system biometric prompt; (b) awards nothing and skipping changes nothing later (no
  "you promised" copy, no streak tie-in); (c) "Make a promise" reads as a vow; the note forbids spiritual
  pressure, so the founder should review the wording; (d) the alarm's Stop also uses press-and-hold (~1 s,
  DESIGN_DIRECTION), so a 1.5 s hold here teaches a similar gesture with a different meaning: keep the visuals
  clearly different; (e) "Tomorrow is a fresh start" is fine but must not depend on an alarm existing.

### 26 Optional reminders (148:187)
- **Frame:** chapter 06. Olive with an alarm clock in a lavender disc, "I'll remind you." / "A gentle nudge to
  make Scripture part of your day." Mint card "Practice reminders · weekly progress / You choose what to
  receive. Change it anytime in Settings." ENABLE REMINDERS; link "Not now".
- **Note:** request the OS notification permission **only on Enable**; respect decline and **quiet hours**; no
  tracking or camera permissions up front; native alarm authorization stays separate.
- **Components:** hero disc, info card.
- **Data:** notification permission result; reminder preferences (none exist yet besides the OS grant).
- **Maps to:** `onboarding.notifications` (requestNotificationPermission). Today this is the **last** step and
  also runs the finish (identity, alarm, `completeOnboarding`); in the design the finish moves after 27, so the
  finish logic must move. Today's preview ("your dove is back") is a flight notification, which D-031 retires.
  **Flags:** "weekly progress" notifications and quiet hours do not exist in the app (new features); on Android
  the prompt may already have been answered at 23 (see 23b); a denied state is not drawn.

### 27 Save your progress: sign up or sign in (148:224), with states 02 Sign in with email, 03 Create account
- **Frames:** (1) chapter 06. Blue hero card with celebrating Olive: "Keep your journey safe." / "Save your
  progress and **Olive**." CONTINUE WITH APPLE (dark), CONTINUE WITH GOOGLE, CONTINUE WITH EMAIL; "Terms of
  service · Privacy policy"; primary **CONTINUE AS GUEST**; link "Already have an account? Sign in". (2) Olive
  "Good to see you again!" "Welcome back." / "Sign in to recover your existing journey." EMAIL ADDRESS,
  PASSWORD, "Forgot password?", SIGN IN; link "Use another sign-in method". (3) Olive "Let's keep your progress
  safe." "Save your journey." / "Create an account to back up your progress." Email, "Create a password",
  Terms · Privacy, CREATE ACCOUNT; link "Continue without an account".
- **Note:** Apple / Google / email are proposed; the **guest path stays accessible**; signing in to an existing
  account **merges only explicitly supported data and preserves current alarms**; implement secure auth,
  verification, recovery and age-appropriate consent.
- **Components:** provider buttons (dark Apple, white Google/email), text fields with floating labels, legal
  links row.
- **Data:** auth identity. Guest = Supabase anonymous user (finish.ts `signInAnonymously`). New account should
  **link** to that anonymous user; existing account needs a defined merge.
- **Maps to:** **new screen**; today sign-in is only on Welcome (SignInSheet, Apple and Google) and the guest
  identity is made silently at the finish. **Flags:** (a) progress loss: AuthContext has `signInWithIdToken`
  / `signInWithOAuth` but no `linkIdentity`, so "Continue with Apple" after a guest lesson would switch to a
  new user and orphan the queued lesson, confession and dove name; (b) email + password auth, verification,
  reset and age consent do not exist today (new backend work); (c) "Save your progress and Olive" hard-codes the
  sample name; it must use the user's dove name; (d) for an existing account, the merge rule must say what
  wins (dove name, alarms, today's activity) and must never delete or reset alarms (finish.ts `returning`);
  (e) error, loading, offline, "check your email" and forgot-password states are not drawn.

### 28 Your plan is ready (148:331), with state 02 Your plan: alarm not yet set
- **Frames:** no back, no chapter bar. "YOUR JOURNEY STARTS NOW", celebrating Olive on a sun disc with stars,
  Baloo "You're ready!" / "Tomorrow begins with the Word." Summary card with three rows: **Foundations** "Your
  first pathway"; **6:30 AM · Weekdays** "Alarm scheduled"; **1 Scripture-active day** "First practice
  recorded". BEGIN MY JOURNEY; link "Review alarm settings". (2) Same with "**Alarm not set** / Set it up
  whenever you like" and link "Set up my alarm".
- **Note:** celebratory activation summary; show the **actual alarm scheduling state and activity status**;
  the existing no-alarm state is kept.
- **Components:** celebration layout, PlanSummary card (icon tile + title + subtitle rows).
- **Data:** read only: native alarm status (alarm store / native list), settled progress (`HomeSnapshot` style
  server read, `scriptureActiveDays`), the first unit.
- **Maps to:** **new** (today the finish goes straight to Home). No paywall, trial or price is drawn (good,
  D-011). **Flags:** (a) "Alarm scheduled" may show only after the native scheduler confirms (Android can fail,
  finish.ts stops with a retry); a "scheduling" and a "failed, retry" row are not drawn; (b) "1
  Scripture-active day / First practice recorded" must come from the server after settlement, never a local
  guess (rule 6); skipped-both (0 days), pending and offline rows are not drawn; (c) "Tomorrow begins" assumes
  tomorrow is an alarm day; (d) "Foundations" must be the real first unit's localized name; (e) the finish
  (alarm creation, `completeOnboarding`) has to run before this screen for (a) and (b) to be true, which moves
  it out of 26.

### 29 First Home handoff (148:144)
- **Frame:** no chrome. "DAY ONE", celebrating Olive, Baloo "See you tomorrow!" / "Your next Scripture moment is
  waiting." Card "NEXT SCRIPTURE ALARM / 6:30 AM · Weekdays / Psalm 23:1 · Declare". Mint card "✓ First memory
  practice / ✓ First confession". OPEN HOME; link-style caption "Your journey continues here." (not a link).
- **Note:** transition into the existing Home V2 with **real completed goals** and the next native alarm state;
  a **handoff preview, not an extra required modal**; **no duplicate XP/energy**; guests may continue; **no
  premium prompt**.
- **Components:** celebration layout, NextAlarm card, completed-goals checklist.
- **Data:** read only.
- **Maps to:** end of the finish (`completeOnboarding`, then the root gate opens Home). **Flags:** (a) 28 and 29
  are two near-identical celebrations back to back; the note says 29 must not be a required extra screen, so
  consider merging or auto-advancing; (b) "Psalm 23:1" conflicts with D-008 and the real alarm verse;
  (c) the checklist must list only server-settled activities and drop skipped ones (no "First confession" tick
  after "Skip for now" on 13); (d) "energy" no longer exists (D-031); (e) no-alarm and iOS < 26 variants are not
  drawn; (f) `startFreeTrial()` stays an invisible gate call (D-011).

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
| — | *(none)* | 5 `onboarding.yourName` | **dropped** (not in any of 01 to 29) |
| 09 | Your daily rhythm | 2 `onboarding.pillars` (info part) | new info screen |
| 10 | First memorization: read | 6 `onboarding.firstLesson` | changed format |
| 11 | First memorization: recall (+ try again) | 6 `onboarding.firstLesson` | changed format |
| 12 | First memorization: feedback | 6 `onboarding.firstLesson` | changed |
| 13 | First confession: Scripture + declaration | 7 `onboarding.firstConfession` | restyle |
| 14 | First confession: recital (+ mic denied) | 7 `onboarding.firstConfession` | new spoken mode + mic ask |
| 15 | First milestone | 8 `onboarding.results` | changed (shows counts) |
| — | *(none)* | 9 `onboarding.introFlight` (first keepsake, `intro_claimed`) | **removed** from onboarding ("no discovery reward"); D-033 keeps the intro flight in code, optional |
| 16 | Your first streak | — | new |
| 17 | Your first week | — | new |
| 18 | How Scripture alarms work | 10 `onboarding.alarm` (intro) | new intro screen |
| 19 | Wake-up time | 10 `onboarding.alarm` (time half) | restyle: wheel picker, dynamic primary label |
| 20 | Repeat days | 10 `onboarding.alarm` (days half) | split out; adds one-time (not drawn) |
| 21 | Recital mode (Declare / Memorize) | — (finish.ts hard-codes `verseMode: "memory"`) | new; default changes to Declare |
| 22 | Optional wake-up checks | — (alarm editor only) | new in onboarding |
| 23 | Alarm permission (+ unavailable) | 11 `onboarding.alarmPermission` | restyle + new denied state |
| 24 | Test your alarm (+ "Did you hear it?") | — (Settings "Test Alarm" only) | new; never rewarded |
| 25 | Your commitment (hold, + confirmed) | — | new; symbolic, awards nothing |
| 26 | Optional reminders | 12 `onboarding.notifications` (request only) | restyle; finish moves out of this step |
| 27 | Save your progress: sign up / sign in (+ email sign-in, + create account) | (anonymous identity inside finish.ts; SignInSheet on Welcome) | new screen; needs identity linking and email auth |
| 28 | Your plan is ready (+ alarm not set) | — (finish goes straight to Home) | new; read-only, server-confirmed |
| 29 | First Home handoff | finish in 12 `notifications`, then the root gate opens Home | new preview; must not be a required modal |

Contract impact: `ONBOARDING_STEPS` (12 to about 29 screens, plus sub-states), the screen registry in
navigation.ts, `stepCompletedEvent`'s `step_index` (funnel indices shift), the `lastStep` resume key, the
`AlarmDraft` shape (add `verseMode`, `wakeUpCheckTypes`, one-time), and the returning-user short path (today:
meet, name, intro flight, then Home; the intro flight is no longer in onboarding) all need updating by their
owners. The finish (`useFinishOnboarding`) has to move from 26 to between 27 and 28 so that 28 and 29 can show
the real alarm and progress state.

## Conflicts to flag

1. **Bible translation vs WEB only (D-008).** Step 05 offers KJV and WEB and the sample content in 10 to 13 is
   KJV ("PSALM 23:1 · KJV", "The LORD is my shepherd; I shall not want."). 21 ("Psalm 23:1, use the verse you
   just practiced") and 29 ("Psalm 23:1 · Declare") carry the same sample passage into the alarm. D-008 makes
   `engwebp` the only launch edition; D-002 (KJV) is superseded. Also "World English Bible" may only label the
   unaltered text (D-008 note). Options for the founder: drop step 05 at launch, or show it with one option
   (pointless), or record a new decision adding KJV (needs seeding, edition ids per verse, i18n). Until then
   all Scripture in these screens must render WEB `engwebp` from the content bundle, and the alarm verse stays
   the passage actually practised (today `alarmVerse()`, Unit 1's first passage).
2. **A test alarm must never award progress, and must stay safe (24).** The design says "No XP or streak
   credit is awarded" (good). Required: the ring is `kind: "test"` (`isTestRing`), the server answers
   `test_alarm` (NOT_REWARDED_REASONS), and it also never counts as a Scripture-active day, a streak day or a
   Journey day (D-031, D-033). The native Stop must work throughout (D-024), the test must not run the alarm's
   wake-up checks by default (a user could be stuck in a ringing check on Android; D-027 fallback still
   applies if it does), and the one-shot test schedule must be cancelled after. Today's only test (Settings)
   is a JS preview, not the "native supported alarm path" the note asks for. Never open the ringing screen in
   a web preview: it plays out loud.
3. **No paywall in onboarding.** None drawn in 01 to 29. Welcome says "no premium", 29 says "no premium
   prompt", 28 has no price or trial. D-011: everything free. finish.ts still calls `startFreeTrial()` as a
   gate mechanism; that must stay invisible.
4. **Skipped activities award nothing.** Skip links exist on 02 to 05, 06 ("Skip story"), 07 ("Skip
   animation"), 09 ("Skip to alarm setup", jumps over both activities), 13 ("Skip for now"), 15/16
   ("Continue"), 17 ("Skip plan preview"), 19 ("Skip alarm setup"), 21 ("Choose later"), 22 ("Customize
   later"), 23 ("Set an alarm later"), 24 ("Skip test", "Skip confirmation"), 25 ("Skip for now"), 26 ("Not
   now"), 27 ("Continue as guest"). 15's note asks to "adapt if the user skipped", but no skipped-state frames
   are drawn for 15, 16, 17, 28 or 29: 28 always says "1 Scripture-active day / First practice recorded" and 29
   always ticks "First memory practice" and "First confession". Required: variants with one or zero
   activities, and 16/17 hidden when nothing eligible happened. 25's hold and 24's test award nothing in any
   path. "Show me the verse" (11) and "Read and confirm instead" (14) need a stated reward rule (read-confirm is
   today's `mode: "read"` and does settle).
5. **Contextual permission asks.** Mic: asked at "Tap to speak" with a denied state (good). Alarm: asked on 23
   only after Enable, and only if an alarm was chosen (good, matches today). Camera: 22's note says only if
   Devotional is chosen, but not *when*; it must be asked in onboarding at selection (or at first use outside a
   ring), never first while an alarm is ringing. Notifications: asked on 26 only on Enable (good). **But on
   Android the alarm permission is the notification permission** (permissions.ts), so 23 and 26 trigger the
   same OS prompt; 26 must read the current status and not pretend to ask again. "Open device settings" (14b,
   23b) needs a return path that re-reads the status.
6. **Resume after interruption.** Today `draft.lastStep` resumes at the last screen. The design adds ~17
   screens and multi-screen steps (10 to 12, 13 to 14, 24 test then confirm, 27 sub-forms) with no defined
   resume points: where does a user land if killed mid-recall, mid-recital or mid-test? A test alarm still
   scheduled after a kill must be cancelled on relaunch. Not drawn or noted.
7. **Milestone, streak, plan and handoff must show only server-confirmed progress.** 15 shows "1 / 1", 16
   "1 day streak", 17 colours D1 green, 28 "1 Scripture-active day / First practice recorded" and "Alarm
   scheduled", 29 ticks two activities and shows the next alarm. Before an identity exists, lessons and
   confessions are only queued; the client must never show a local guess at XP or streak (reward-settlement.ts
   rule 6). Needs: an identity (guest or account) created before 15 so the queue can settle, pending and
   offline states, "Alarm scheduled" only after the native scheduler confirms (Android can fail; finish.ts
   stops with a retry), and the finish run before 28. Weekdays are the user's local dates, week start
   locale-aware, the flame the streak orange `#E57C06` (D-030 supersedes D-023). 29: no duplicate XP and no
   "energy" (D-031 removed energy).
8. **Reason / obstacles / familiarity answers.** *Resolved by D-032:* kept on the device, used only to
   personalize wording, never gate content, change rewards or difficulty, or go to analytics. Consequences: the
   draft needs local fields; `public.onboarding_answers` and `services/onboardingSync.ts` must not be written;
   04's note "adjust scaffolding" is **overruled** (no difficulty change). Still open: how 02 relates to
   `saveChosenPillars` (Home emphasis today).
9. **Story / world direction.** 01 "no Ark backdrop", 06 "not a full-bleed Ark scene", 07 nest, and 15 "no
   discovery reward" plus no intro flight step depart from D-017/D-018/D-019 and DESIGN_DIRECTION §4.2. D-028
   makes Figma the visual source of truth, D-031 retires daily flights and energy, and D-033 keeps the intro
   flight in code as optional, so the design's direction now mostly stands; the nest-before-land detail (07)
   still needs a founder nod.
10. **Your-name step dropped** in all of 01 to 29: `draft.userName` and the `display_name` write would go unused
    (27's email sign-up asks no name either). Confirm.
11. **Lesson format** (10 to 12): multiple-choice cloze with a red x differs from §4.3 (word tiles, soft clay
    miss sheet, no red x). Distractor words are new authored content needing review.
12. **Sign-in must keep the user's progress (27).** The guest path is kept (good). But AuthContext has only
    `signInWithIdToken` (Apple) and `signInWithOAuth` (Google), no `linkIdentity` and no email/password. A
    guest who reaches 27 has already done a lesson, a confession and named the dove; "Continue with Apple" or
    "Create account" must **link** to the existing anonymous user, not create a new one, or the queued
    settlements, dove name and alarms are orphaned. "Already have an account? Sign in" needs a defined merge
    (the note: "merges only explicitly supported data and preserves current alarms"): what happens to today's
    guest activity, which dove name wins, and alarms are never reset (finish.ts `returning`). Email auth,
    verification, password reset and age-appropriate consent are new backend work. Error, loading, offline and
    "check your email" states are not drawn.
13. **Wake-up checks vs D-024 / D-027 (22).** Checks keep the alarm ringing until done on Android (D-024), but
    22 frames them as "make waking easier" with no word about the sound continuing. It must say so, and say the
    system Stop always works and that a check that can't run falls back to math, then an in-app Stop after 3
    tries or 2 minutes (D-027). On iOS the AlarmKit system Stop silences the alarm before the app opens, so
    checks run silently there: platform-specific copy. Devotional uploads a photo for server verification
    (devotionalService.ts): needs a privacy line. Math uses the flame icon (the streak symbol).
14. **iOS AlarmKit (iOS 26+) vs Android.** 19 to 24 and the alarm rows of 28/29 have no iOS < 26 variant
    (D-016: no alarms, no notification fallback); 23b's "try device settings" is wrong there because no setting
    fixes it. The whole alarm chapter should collapse to one "alarms need iOS 26" note. 23's "Use a backup alarm"
    card is good and should also appear on the iOS < 26 path. Android: notifications permission doubles as
    the alarm permission (see 5); exact-alarm and full-screen access issues route to TroubleshootSheet. 24's
    test must use AlarmKit on iOS and the native AlarmService on Android, each with its own Stop.
15. **Recital mode default and safety copy (21).** The note makes Declare the default for the first alarm; the
    finish creates `verseMode: "memory"`. "Choose how you want to recite when your alarm rings" and 18's "Wake.
    Recite. Begin." must not suggest the recital is required to stop the sound (D-003: rewarded, never
    enforced).
16. **"Tomorrow" is hard-coded.** 19 ("Tomorrow · 6:30 AM"), 25b ("Tomorrow is a fresh start"), 28 ("Tomorrow
    begins with the Word") and 29 ("See you tomorrow!") assume the next ring is tomorrow. With the weekday
    default, on a Friday or Saturday it is not. Labels must use the computed next occurrence (19's own note),
    and 28/29 need wording for "no alarm" and "next ring in N days". 20's one-time option and today's rule
    "at least one day" conflict.
17. **Commitment hold is symbolic only (25).** The design already says "A symbolic gesture, not a biometric
    scan" and the note forbids biometric collection, signature storage and spiritual pressure. Build rules:
    never call LocalAuthentication / Face ID / Touch ID; store nothing beyond a local "seen" flag; no reward, no
    streak link, no later "you promised" copy; tap alternative and skip equal in outcome. "Make a promise" reads
    as a vow; founder copy review. The 1.5 s hold resembles the alarm's press-and-hold Stop (~1 s): keep the
    visuals clearly different.
18. **The dove is user-named.** 27 says "Save your progress and Olive." and 08's button "MEET OLIVE": every
    mention must interpolate the user's chosen name (`useDoveName`), with long names tested. "Olive" is only the
    sample.
19. **Two back-to-back celebrations (28, 29).** Both are full celebratory screens with overlapping content. 29's
    note says it is "a handoff preview, not an extra required modal": consider merging 29 into 28 or into
    Home's first render.

## Not drawn (in the 29 pages)

- Permission denied for **notifications** (26); mic denied (14b) and alarm unavailable (23b) are drawn.
- Alarm **scheduling in progress / failed** (finish.ts stops with a retry on Android) on 23, 28 and 29, and the
  iOS < 26 "alarms unavailable" path (D-016) for 18 to 24.
- 24: the test ringing itself, the "No, troubleshoot" result, and a test that never rang.
- 20: one-time (no repeat) and custom-days summaries; 19: 24 h locale picker.
- 22: the selected-state primary label, camera permission ask and denial, the "sound keeps ringing" explanation.
- **Offline** anywhere (settlement queued, sign-in impossible, content missing, test alarm offline).
- **Sign-in / sign-up errors**, loading, email verification, forgot-password flow, account-merge outcome,
  anonymous sign-in timeout (finish.ts waits 15 s then offers retry) and the finishing / failed-with-retry
  screen.
- **Returning user** short path (sign in on Welcome or 27, then which screens; alarms never reset).
- Name validation errors on 08.
- Recital listening / recognizing / partial match / retry states on 14.
- Skipped-activity variants of 15, 16, 17, 28 and 29 (zero or one activity, no alarm on 29).
- Pending-settlement rows on 28 and 29.
- Passage picker for "Choose another passage" (10).
- Dark mode, large text, long dove names in "MEET OLIVE", 27's hero text and bubbles, other locales (D-009).

## Source files checked

- `artifacts/mobile/lib/contracts/navigation.ts` (ONBOARDING_STEPS)
- `artifacts/mobile/app/onboarding/*.tsx` (incl. `alarm.tsx`, `alarm-permission.tsx`, `notifications.tsx`)
- `artifacts/mobile/features/onboarding/draft.ts`, `finish.ts`, `permissions.ts`, `SignInSheet.tsx`
- `artifacts/mobile/lib/onboarding/events.ts`, `alarmTime.ts`
- `artifacts/mobile/lib/contracts/reward-settlement.ts` (NOT_REWARDED_REASONS `test_alarm`), `flight.ts`
- `artifacts/mobile/lib/alarm/ringingScreen.ts` (`isTestRing`), `app/alarm/ringing.tsx`,
  `lib/wakeUpChecks.ts`, `services/devotionalService.ts`, `components/TroubleshootSheet.tsx`,
  `app/(tabs)/me/settings/index.tsx` (Test Alarm), `context/AuthContext.tsx`
- `artifacts/mobile/services/onboardingSync.ts`, `supabase/migrations/001_schema.sql` (onboarding_answers)
- `docs/product/DECISIONS.md` (through D-033), `docs/design/DESIGN_DIRECTION.md` §4.2, `docs/contracts/ids.md`
- Private PNG export `docs/private/figma-export/109` to `119` (not committed)
