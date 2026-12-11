# Audit 03: Confess and Alarms pages (Figma)

Figma file `XWm4FNdJxwVt4VG5vo8oeV`. Audited 2026-12-11 from layer metadata (names, text, positions) and the handoff note frames on each page. No screenshots were taken; where this audit says where a button sits, that comes from layer positions in the 390x844 frames. Nothing in Figma was changed.

App paths are relative to `artifacts/mobile/`.

## Contents
1. [Findings that apply to every page](#1-findings-that-apply-to-every-page)
2. [Alarm safety review](#2-alarm-safety-review)
3. [Alarm states the app has that Figma lacks](#3-alarm-states-the-app-has-that-figma-lacks)
4. [Confess pages](#4-confess-pages)
5. [Alarms pages](#5-alarms-pages)
6. [Route map](#6-route-map)

---

## 1. Findings that apply to every page

- **Status of the designs.** Every page ends with a "Scope" note saying it is a set of static, editable states and that nothing is wired. Counts, XP figures (+20), session sizes and content are examples only.
- **Translation.** Every Scripture sample is labelled **KJV**, and Choose Scripture has a "KJV ▾" picker. D-008 sets WEB `engwebp` ("the LORD") as the only launch translation. All samples and labels need replacing, and a translation picker isn't needed at launch.
- **Companion name.** The companion is called **"Olive"** in copy such as "Olive is growing!" and "Start your day with Olive". D-012 says each user names their own companion, so this must be the user's chosen name.
- **Wrong back-button label.** Every alarm sub-screen has a back control layer named **"Back to Confess"** (pages 37, 39–49, including Ringing, Challenge and Recital). This is a copy-paste error, but on the ringing flow it is also a safety problem (see §2).
- **Tab bar.** Figma draws five tabs: Home, Memorize, Confess, Alarms, Me. The app has four: Home, Learn, Alarms, Me (`app/(tabs)/`). Confess lives inside Learn as `activity.confession`. Adding a Confess tab is an information-architecture decision for the founder, not just a restyle.
- **Shared visual system.**
  - Alarm pages from 38 on reuse the Home V2 header: Ark art, a sky scrim, a standing companion and a nest, each on its own layer.
  - Primary buttons have a 3D "button depth" edge, with a sticky action bar and helper text under it.
  - Celebration screens follow a Duolingo pattern: a large companion, stars and reward tiles.
- **Reward rules in the notes are consistent and good:**
  - XP is committed idempotently before it is shown.
  - Repeats earn nothing more.
  - No XP for browsing, setup, checks or saving.
  - The streak screen appears only for the day's first qualifying activity.
  - Test alarms earn nothing.

---

## 2. Alarm safety review

Rules checked: a ringing alarm is always on top and Stop is always reachable; Stop comes before any unlock, recital or network step; D-024 and D-027; snooze; "Stop only" while alarms load; test alarms never award progress; the AlarmKit system UI on iOS cannot be designed.

What the app does today (`app/alarm/ringing.tsx`, `components/recital/WakeUpCheckFlow.tsx`, `lib/wakeUpCheckFallback.ts`, `lib/alarm/ringingScreen.ts`):
- The screen renders from native state. Stop is on screen from the first frame.
- Stop is a large press-and-hold button: about 1 s, with a fill ring and a one-step screen-reader action.
- Wake-up checks ring until they are done (D-024).
- If the photo check can't run, the app switches to math and shows a banner (`alarm.checks.switchedToMath`).
- After 3 failed tries or 2 minutes, an in-app "Stop alarm" appears (`alarm.checks.stopOffered`).
- The verse recital silences the alarm before the mic opens (`onBeforeRecording={() => stopAlarm(true)}`).
- Until the alarms have loaded, the screen offers Stop only.
- If another alarm rings during the flow, a Stop banner for it appears on top.
- If the screen crashes, the fallback still shows a Stop.
- Stopping without reciting shows "Good morning", with no shaming.

| # | Severity | Conflict | Where in Figma | Rule |
|---|---|---|---|---|
| S1 | **Blocker** | On every ringing, check and recital screen, Stop is a **small text link** at the bottom ("Stop alarm / accessibility", about 16 px tall), under "Begin wake-up" and "Snooze". It is not the big hold-to-stop button. That fails the 44 pt target the designs require elsewhere and demotes the most important control. | 119:124, 119:161, 119:199; 121:3, 121:39, 121:75, 121:107; 121:283, 121:318, 121:356, 121:408 | Stop is always reachable and primary |
| S2 | **Blocker** | A **"Back to Confess" chevron** sits at the top left of the challenge and recital screens. On a ringing flow, a back control is a way to leave the screen that must stay on top, and the label sends the user to the wrong tab. | 121:2 and 121:282 (all frames) | Ringing alarm always on top |
| S3 | **Blocker** | **The recital runs while the alarm is still ringing.** It is the "Final step", and the Stop link is still there, so the sound is still on. The Memorize retry frame (121:408: "72% match", needs 85%, "Try again") leaves the user stuck retrying with the alarm going. The app silences the alarm when the recital starts. | 121:283 to 121:408 | Stop before the recital; D-003 and D-024: the recital is rewarded, never enforced |
| S4 | **Blocker** | **The copy treats the recital as the way to stop the alarm.** Examples: "Recite to dismiss", "Recite Scripture to dismiss your alarm", "Scripture recital remains required", "2 selected · Scripture recital required", and the flow "Alarm → Typing → Math → Recite" with no Stop step. | 96:156, 99:13, 99:387, 103:151, 107:149 note, 121:143 (both frames) | D-003 and D-024 |
| S5 | High | **Stop shows from the first second of the checks.** D-024 and D-027 keep the alarm ringing through the checks. The in-app Stop should appear only after 3 failed tries or 2 minutes; the system Stop works at all times. | 121:2 (all frames) | D-024, D-027 |
| S6 | High | **The fallback chain is wrong and isn't drawn.** "Camera unavailable" (121:107) offers "Use typing instead" and "Open camera settings". D-027 says to switch to **math**. There is no fallback banner, no failed-try count, no 2-minute clock, and no "Having trouble? You can stop the alarm here." state. "Use an alternative check" on every frame would let the user choose a check, which D-027 does not allow. | 121:2 | D-027 |
| S7 | High | **AlarmKit is never mentioned.** The 119:123 note says the OS lock-screen controls are separate and that the app can't override system dismissal. That is right, but no frame or note says that on iOS 26 the first ringing screen is the AlarmKit system UI, which can't be designed. The in-app screen shows only after the user opens the app (`fromAlarmKit`). Android's full-screen notification with its Stop action is also not drawn. The design team must not mock a custom lock-screen alarm for iOS. | 119:123, 99:2, 103:2 | Native alarm contract |
| S8 | Medium | **No "Stop only" state while alarms load**, and none for a missing or not-yet-loaded record. Every ringing frame assumes the verse, checks and label are known. | 119:123 | Native alarm contract §4.8 |
| S9 | Medium | **Snooze.** There is a fixed "Snooze 5 min"; the app uses the alarm's own snooze length (default 9) and shows it only when snooze is allowed. No snooze button on the check or recital screens, which matches the app. The snoozed-countdown frame (119:199) is a new screen; the app currently just leaves after snoozing. Snooze length picker is deferred (99:432). | 119:124, 119:199 | Snooze |
| S10 | Medium | **No test-alarm version of the ringing screen.** The app shows a "Test alarm" badge on it. The test celebration screen (121:757) is good: "No XP, streak or wake-up credit added." | 119:123 | Test alarms never award progress |
| S11 | Low | The typing check's phrase ("Morning by morning, I will seek the Lord.") is not a verse. It needs a "wake-up phrase" label so it isn't read as Scripture. The recital card shows "Psalm 23:1 · KJV"; it must use `engwebp`. | 121:3, 121:283 | D-008, Scripture safety |
| S12 | Low | The normal-alarm frame (119:161) says "Dismiss alarm" as the main button. That's fine for normal alarms, but it should be the same Stop control so muscle memory carries across. | 119:161 | Consistency |

**What Figma gets right:**
- The notes say to always offer an accessible stop.
- An emergency stop gives no Scripture credit.
- No paywall on the ringing screen.
- Cache the verse so the recital works offline, and never trap the user behind a network failure.
- No rewards for tests or emergency stops.
- Camera images are never stored.
- Mic only on tap.
- 121:581 sends normal and emergency stops to a simple completion screen, not to Scripture practice.

---

## 3. Alarm states the app has that Figma lacks

| App state | App source | Figma |
|---|---|---|
| Alarm permission denied | `alarmPermission.denied` / `fullScreen`, `features/home/AlarmPermissionBanner.tsx`, `app/onboarding/alarm-permission.tsx` | **Drawn**: 96:305, 103:312, 121:908 (troubleshooting) |
| Android full-screen-intent permission | `alarmPermission.fullScreen` | Missing |
| Scheduling failed ("Alarm Not Scheduled" alert; iOS AlarmKit configure-error banner) | `app/(tabs)/alarms/index.tsx` | Missing. 103:312 is named "scheduling issue" but shows the permission message; 99:432 says only "retry, never false success" |
| iOS below 26, alarms unavailable (D-016) | `alarm.engineUnavailable` string (not yet used on a screen) | Missing |
| Offline or alarm fetch failed ("Couldn't load your alarms. Tap to retry.") | `alarms/index.tsx` | Missing. 121:450 and 113:2 mention offline only in notes |
| Check fallback banner ("…here's a math problem instead.") | `alarm.checks.switchedToMath` | Missing. 121:107 shows a different, wrong fallback |
| In-app Stop after 3 failures or 2 min ("Having trouble?…") | `alarm.checks.stopOffered` / `stop` | Missing |
| Check progress save error ("Couldn't save your progress. Tap to retry.") | `alarm.checks.saveError` | Missing |
| Big hold-to-stop button with fill ring and "Hold to stop" caption | `ringing.tsx` | Missing (a small text link instead) |
| "Good morning" after Stop | `alarm.ringing.goodMorning` | Missing as a state. "GOOD MORNING" is only a small heading over the time on 119:124 |
| "Stop only" while alarms load or the record is missing | `lib/alarm/ringingScreen.ts` | Missing |
| "Another alarm is ringing" banner with its own Stop | `alarm.ringing.anotherAlarm` | Missing |
| Ringing crash fallback (Stop plus Try again) | `RingingCrashFallback` | Missing |
| Test-alarm badge on the ringing screen | `alarm.ringing.test` | Missing (only the test result screen is drawn) |
| "Can't speak? Type instead" during the recital | `alarmRecital.cantSpeak` / `typeInstead` / `typePrompt` | Missing. 121:408 offers only "Switch to Declare" |
| Microphone denied during the recital | (RecitalFlow) | Missing (only mentioned in notes) |
| Retired or follow-up alarm event (blank screen) | `isRetiredAlarmEvent` | n/a (not visual) |

Figma also lacks these alarm screens: delete and discard confirmations, the snooze-length picker, a 12/24-hour variant, a one-time alarm state, and math difficulty settings. The app has a "Configure Math wake-up check" screen with `mathDifficulty`.

---

## 4. Confess pages

### Rules for confessions, checked against the app
The app (`features/learn/confession/ConfessionFlow.tsx`, `app/(activity)/confession/[confession].tsx`):
- shows one confession in serif, **always labelled as a paraphrase**, with its Scripture on a separate card;
- has the modes **Aloud / Silently / Read it** (`confession.mode.*`);
- has an "Amen, I believe it" button;
- has **no recording and no score**;
- shows XP from the server once it is settled.

Checked against that:

- **Paraphrase label.** The session and preview screens keep "SCRIPTURE / ORIGINAL SCRIPTURE" and "MY CONFESSION" apart, with the confession marked "Based on [reference]". The word **"paraphrase" never appears**; the copy says "derived" or "Based on". Home cards, saved cards and the completion screen show only a title and reference. Keep the app's explicit "Paraphrase" label on every place confession text appears, including the cards.
- **Non-speaking option.** Figma's default is the **microphone**:
  - "Start confessing" has a mic icon, and there is a "Listening" waveform and timer.
  - The only way around it is a small "Continue without microphone" link (75:3, 86:98) and "Read aloud or silently · No test" (86:16).
  - There is no Aloud / Silently / Read it picker.
  - The completion title "You spoke the Word!" is wrong for silent and read sessions. Notes on 88:175 ask for "You made time for the Word!", but that variant isn't drawn.
- **Microphone and recording.** Figma's listening state (live levels, "Stop recording", "Pause") brings in mic capture, which the app deliberately doesn't have. Adopting it needs a founder decision, a privacy disclosure (86:215 says "prefer ephemeral audio and disclose retention"), and permission-denied and failure states. **None of those states is drawn** on any Confess page.

### 71:2 "25 — Confess Home / Speak the Word" (V1; superseded by 73:2)
- **Frames:**
  - 71:19 "daily session ready" (default)
  - 71:126 "daily goal complete" (done state)
  - 71:233 handoff note
- **Notes:**
  - Daily loop: 3 short Scripture-derived confessions, about 2 min, starting with an identity collection.
  - The preview is "derived from 2 Cor 5:17, not a quotation". The session shows the original Scripture with its translation, separate from the first-person confession, which needs theological review.
  - Count each planned item once a day. Repeats earn no XP.
  - No recall score or mastery.
  - Themed collections, favourites and optional reminders. Don't assume the user is in distress.
- **Components:** Confess / Collection cards "Peace & trust" (71:3) and "Faith & courage" (71:11). Icons: flame, mic, book, alarm, chevron. Five-tab bar.
- **Sheets:** none.
- **Assets:** sunrise shoreline, morning sun, "Original Olive with olive branch".
- **Data:**
  - streak days
  - today's collection (name, item count, minutes)
  - preview confession with its source reference
  - spoken today (n of 3) and spoken this week
  - collections list
- **App has:** confession passages in content bundles (`findConfession`), XP, streak. It has no "collections", daily three-item session, weekly count or reminders.
- **Route:** new (Confess hub). Today confessions are entered from Learn.
- **Not drawn:** a non-speaking start, loading and offline states, an empty state (no collections), the reminders screen.

### 73:2 "26 — Confess Home V2 / Clean hero" (**V2, final candidate**)
- **Frames:**
  - 73:3 "session ready" (final)
  - 73:97 "goal complete" (final: "✓ Complete", "3 of 3 spoken", "Confess again", happy Olive)
  - 73:191 handoff note
- **Notes:** a calmer top section (one headline, "Speak the Word daily.", the companion with a halo, more white space). Everything below matches 71:2.
- **Components:** same as 71:2.
- **Assets:** ivory-to-cream gradient, companion with branch, happy companion, halo.
- **Data:** same as 71:2.
- **Route:** new.
- **Not drawn:** as for 71:2. The "spoken" copy assumes the user speaks aloud.

### 75:2 "27 — Daily Confession / Speak the Word" (session flow, final states)
- **Frames:**
  - 75:3 ready: close, 3-part progress, a SCRIPTURE panel "ref · KJV", a separate MY CONFESSION panel "Based on…", "Start speaking" mic button, "Continue without microphone" link
  - 75:47 speaking: "Listening", timer, levels, "No accuracy score", "Finish confession", "Stop recording"
  - 75:113 next item, progress saved
  - 75:157 completed: "You spoke the Word!", 3 of 3, +20 XP, shared goal card
  - 75:203 handoff note; 75:218 sample item
- **Notes:**
  - Resumable; three items.
  - Exact translation shown above the separately labelled first-person text; never imply the confession is a quotation.
  - Mic only on tap, with real levels, and the user decides when to finish. Never judge speed, wording or faith.
  - The no-mic path is self-confirmed and tracked separately.
  - Large text, silent participation and mic-permission recovery are required.
  - XP is awarded once, and the streak celebration shows only for the day's first qualifying activity.
- **Sheets:** none.
- **Assets:** companion with branch, celebrating companion, stars, leaf, mic.
- **Data:**
  - for each item: title, Scripture reference, translation id, verse text, confession text, source reference
  - session progress
  - committed XP and goal result
  - whether today's streak qualifies
- **App has:** one item at a time, the three modes and server XP. It has no multi-item session, mic capture or "self-confirmed vs detected" split.
- **Route:** `app/(activity)/confession/[confession].tsx`, to be extended to a session of N items.
- **Not drawn:** the mode picker, mic denied, no speech detected, offline, large-text layout.

### 77:16 "28 — Explore Confessions / Speak into every season" (catalogue, final)
- **Frames:**
  - 77:65 browse all
  - 77:132 Peace filter
  - 77:184 scrolled grid
  - 77:254 handoff note
- **Notes:**
  - One featured collection ("My Identity in Christ") and a grid of 8 themes.
  - Theme chips and search over titles, tags and descriptions.
  - Search, empty and error states use the same grid.
  - Nothing is locked, and browsing earns no XP.
- **Components:** 8 cover cards (Peace & trust, Faith & courage, Wisdom & direction, Strength & endurance, Gratitude & joy, Rest & renewal, Identity in Christ, Hope & perseverance).
- **Assets:** 8 cover illustrations, the companion, a leaf.
- **Data:** collections (title, tags, count, cover, featured flag), the theme list, a search index.
- **App has:** no collection model.
- **Route:** new.
- **Not drawn:** search results, the empty and error states, the "More" category list.

### 80:2 "29 — Confession Pathway / A daily walk in faith" (V1; superseded by 81:2)
- **Frames:**
  - 80:67 continue day 3
  - 80:161 today complete ("Practice again", "Next: Day 4 · tomorrow")
  - 80:255 journey completed (7/7 days, 21 completions, "Explore another collection")
  - 80:301 handoff note
- **Notes:**
  - 7 days. Each day has 1 focus confession and 2 rotating reinforcements, so there are 7 unique confessions and 21 completions.
  - The day number counts completed sessions; it is not a calendar streak. One new day per local day.
  - Partial sessions are saved, and completed days are never erased.
  - Future days can be previewed and practised without advancing the journey early.
  - "Continue" opens Daily Confession.
  - Repeats earn no extra XP. The finished journey can trigger a milestone once.
- **Components:** Confession pathway / Day 1–7 rows in complete, current and upcoming states (80:3 to 80:59).
- **Assets:** companion with halo, celebrating companion, stars, olive leaf.
- **Data:** a pathway (7 days with topic and reference), the user's pathway progress, partial-session state.
- **App has:** no confession pathway. Learn has a memorisation journey (`app/journey`) that can't be reused as-is.
- **Route:** new.
- **Not drawn:** a missed-day state, a resume-partial state.

### 81:2 "30 — Confession Pathway V2 / Step by step" (**V2, final candidate**)
- **Frames:**
  - 81:20 current day
  - 81:123 today's goal complete
  - 81:224 scrolled to days 4–7 (day 7 is a milestone node)
  - 81:325 journey complete
  - 81:371 handoff note
- **Notes:** Duolingo-style alternating nodes on a dotted trail. The content model and pacing are the same as V1. There is no game map. The final milestone celebrates practice, not spiritual rank.
- **Components:** Confession Path V2 / Node in complete, current, upcoming and milestone states (81:3, 81:7, 81:12, 81:16).
- **Day topics (sample):**
  1. Made new (2 Cor 5:17)
  2. Redeemed (Eph 1:7)
  3. Free from condemnation (Rom 8:1)
  4. Loved (Rom 8:38–39)
  5. Adopted (Rom 8:15)
  6. Created for good works (Eph 2:10)
  7. Living by faith (Gal 2:20)
- **Data:** as for 80:2.
- **Route:** new. The node component should be shared with the Journey pathway if the styles match.
- **Not drawn:** a missed day, loading.

### 83:2 "31 — Confession Details / Discover the truth"
- **Frames:**
  - 83:59 collection intro (main)
  - 83:127 journey started (2 of 7, "Continue journey")
  - 83:203 full list of 7 ("Practice in any order")
  - 83:287 single-confession preview (separate SCRIPTURE and MY CONFESSION boxes)
  - 83:320 handoff note
- **Notes:**
  - Sits between Explore and Pathway.
  - "Begin" starts the journey; opening or practising another collection never resets it.
  - Everything is readable without joining.
  - No claims of spiritual rank or guaranteed outcomes. Editorial review is required.
- **Components:** Confession Details / Focus 1–7 rows (83:3 to 83:51).
- **Assets:** companion cover with halo.
- **Data:** collection metadata, 7 confessions with references, journey progress, focus commentary.
- **Route:** new.
- **Not drawn:** non-speaking practice, the Save toggle here (it appears only on 91:2), loading, offline.

### 86:2 "32 — Confession Session / Speak with faith"
- **Frames:**
  - 86:16 read Scripture (phase 1: "ORIGINAL SCRIPTURE", "Read aloud or silently · No test")
  - 86:55 ready to speak (phase 2: "MY CONFESSION", "Based on…", mic, "Continue without microphone")
  - 86:101 listening
  - 86:169 single item complete
  - 86:215 handoff note
- **Notes:**
  - One shared session engine: 3 items for the daily session, 1 for single practice.
  - Original Scripture can be opened at any time ("View original Scripture" sheet).
  - Mic only on tap and after permission. The waveform shows audio level, not accuracy. Pause and Finish are available; no auto-advance.
  - The no-mic path is self-confirmed and recorded separately.
  - Prefer ephemeral audio and disclose any retention.
  - No scores.
- **Components:** microphone/Ready (86:3), microphone/Listening/pause (86:10).
- **Sheets:** "View original Scripture" (implied, not drawn).
- **Data:** items, Scripture with translation, confession, mic permission, audio amplitude, progress.
- **Route:** `app/(activity)/confession/[confession].tsx`, which this would replace or extend. **This two-phase "read the Scripture, then confess" structure fits the app's paraphrase rule well.**
- **Not drawn (the notes call these "documented, not separately mocked"):**
  - mic permission denied
  - the self-confirmation screen
  - paused
  - no speech detected
  - offline

### 88:2 "33 — Confession Session Completion / Celebrate the Word"
- **Frames:**
  - 88:13 daily goal achieved
  - 88:61 shared streak celebration
  - 88:103 companion XP growth (optional)
  - 88:140 extra practice after the goal is done (no new reward)
  - 88:175 handoff note
- **Notes:**
  - A celebration router decides which screens show.
  - XP is committed idempotently before it is shown.
  - Silent practice uses the copy "You made time for the Word!".
  - Rive: the companion spreads its wings. A static version is required for reduced motion.
- **Components:** Confess Completion / Daily practice (88:3) and Earned XP (88:8) tiles; Day 1–7 streak instances.
- **Data:** idempotent reward result (XP, goal newly met, streak change, level progress) and the practice mode.
- **App has:** server XP plus "Saved, syncing" (`results.syncing`) and `results.*`.
- **Route:** `app/(activity)/results.tsx` and the done state in ConfessionFlow.
- **Not drawn:**
  - the silent or read variant
  - the "syncing" state (XP not yet confirmed)
  - a milestone frame

### 91:2 "34 — Saved Confessions / Truths to carry"
- **Frames:**
  - 91:42 personal collection
  - 91:119 Identity filter
  - 91:188 empty
  - 91:223 preview with a "✓ Saved" toggle
  - 91:258 handoff note
- **Notes:**
  - One favourites library. Save from the preview; removing shows an Undo toast.
  - De-duplicated by user plus confession id. Removing a save keeps history.
  - Search covers the title, derived text and reference.
  - "Practice all" uses the filtered set.
  - Saving earns no XP.
- **Components:** Saved Confessions / Card ×3 (91:3, 91:16, 91:29).
- **Sheets:** Undo toast (not drawn).
- **Data:** a saved-confessions table (user, confession id, saved time).
- **App has:** none of this.
- **Route:** new.
- **Not drawn:** search with no results, the Undo toast, a non-speaking start.

### 94:2 "35 — Scripture Meditation / Be rooted"
- **Frames:**
  - 94:3 choose passage and time (1/3/5 min or none)
  - 94:54 quiet reading
  - 94:91 reflect (optional private note)
  - 94:128 completion
  - 94:163 handoff note
- **Notes:**
  - A separate practice with no mic. The timer can be paused or hidden.
  - The private note is never shared; it is a proposed extra, not MVP.
  - Meditation is recorded separately from confession and memorisation.
  - **No XP or streak is assumed; that needs an economy decision.**
- **Components:** none.
- **Assets:** mountain landscape, sage veil, the companion.
- **Data:** passage picker, completion records, an optional notes store.
- **Route:** new. Scope is a founder decision.
- **Not drawn:** the passage-picker sheet, timer expired, note save and delete.
- **Speech:** fully non-speaking. Scripture only, with no paraphrase.

---

## 5. Alarms pages

### 96:2 "36 — Alarms Home / Wake with the Word" (V1; superseded by 103:2)
- **Frames:**
  - 96:60 next wake-up
  - 96:156 first alarm (empty)
  - 96:216 all off
  - 96:305 permission needs attention ("Not confirmed", "Restore alarm access ›")
  - 96:391 handoff note
- **Notes:**
  - Feature the earliest alarm that is enabled **and actually scheduled**.
  - Save the pathway verse reference for offline use.
  - Keep "switched on" separate from "confirmed by the OS", and **never claim an alarm will ring** when it isn't confirmed.
  - Provide a test alarm, 44 pt targets and screen-reader status.
  - No XP for setup.
- **Components:** Alarms/Switch On and Off (96:3, 96:5); Alarms/Card Weekend, Backup, Morning (96:7, 96:20, 96:47).
- **Assets:** companion, sunrise halo, dawn gradient.
- **Data:** alarm list, OS schedule status for each alarm, next occurrence and countdown, pathway day and verse, recital mode, checks, permission.
- **App has:** most of it (`AlarmContext`, `features/alarm`). The OS-confirmed status for each alarm is only partial (an alert or banner).
- **Route:** `app/(tabs)/alarms/index.tsx`, which is all hard-coded English today and needs i18n.
- **Not drawn:** scheduling failed, iOS below 26, fetch failed or offline.

### 99:2 "37 — Create & Edit Alarm / Set your morning"
- **Frames:**
  - 99:13 create, Scripture with pathway
  - 99:104 edit, fixed verse
  - 99:195 create, normal
  - 99:284 settings: sound, snooze, test, delete
  - 99:341 Scripture source
  - 99:387 checks
  - 100:99 recital mode
  - 99:432 handoff note
- **Notes:**
  - Create and edit share one form, with a native time picker and repeat days; no days means one-time.
  - A new alarm is enabled **only after native scheduling succeeds**.
  - Handle daylight-saving and time-zone changes and offline verse snapshots.
  - If saving fails, keep the draft and offer a retry.
  - Confirm delete, cancel the native schedule and keep history.
  - A test is clearly marked and earns no XP, streak or credit.
  - The sound and snooze pickers, confirmation dialogs and permission recovery are deferred.
- **Components:** Repeat day selected and unselected (99:3, 99:4); Settings row (99:7).
- **Sheets:** none drawn. In the app this is a sheet (`components/AlarmEditSheet.tsx`, 2,482 lines).
- **Data:** time, repeat days, type, source, verse, mode, checks, sound, snooze, enabled, next-occurrence preview.
- **App has:** all of these except the pathway source, which needs checking.
- **Route:** `components/AlarmEditSheet.tsx`, opened from `alarms/index.tsx`, `alarms/new.tsx` and `alarms/[alarmId].tsx`. Figma uses full screens, not a sheet; decide which.
- **Copy conflict:** "Recite to dismiss" and "Scripture recital remains required" (S4).
- **Not drawn:**
  - the delete and discard confirmations
  - the snooze-length picker
  - permission recovery
  - math difficulty
  - the alarm name field ("Alarm name" exists in the app)

### 103:2 "38 — Alarms Home V2 / Immersive Ark" (**V2, final candidate**)
- **Frames:**
  - 103:56 next wake-up
  - 103:151 first alarm
  - 103:218 all off
  - 103:312 named "scheduling issue" but showing the permission message
  - 103:396 handoff note
- **Notes:**
  - Reuse the Home V2 Ark, scrim, companion and nest as separate layers. The scene comes from the same chapter and time-of-day provider as Home, with a static version for reduced motion.
  - Confirm the next alarm only once native scheduling has succeeded.
  - The permission warning sits above the alarm details.
  - "An ordinary alarm is always available, too."
- **Components:** Alarms V2/Compact Weekend, Backup, Morning (103:3, 103:16, 103:30). Reuses the V1 switch.
- **Assets:** full-bleed Ark, standing companion, nest, dove shadow.
- **Route:** `app/(tabs)/alarms/index.tsx`.
- **Not drawn:**
  - a real scheduling-failed frame with a retry button
  - iOS below 26 (D-016 wants an explanation in place of the list)
  - offline or fetch failed
  - loading

### 107:2 "39 — Alarm Type / Choose your morning"
- **Frames:**
  - 107:43 Scripture selected
  - 107:96 Normal selected
  - 107:149 handoff note
- **Notes:**
  - Scripture is the default for new alarms only, and needs a source and a mode before saving.
  - Normal alarms have no recital and no checks.
  - Switching type keeps the time, repeat, sound and snooze.
- **Components:** Alarm type Scripture and Normal × selected and unselected (107:3 to 107:34).
- **Route:** inside `AlarmEditSheet` (the app's add button opens a menu of pills).
- **Overlap:** duplicates the inline type picker on 99:2; choose one.
- **Copy conflict:** the notes call the recital *required* (S4).

### 110:2 "40 — Recital Mode V2 / Speak or remember"
- **Frames:**
  - 110:69 Declare selected
  - 110:134 Memorize selected
  - 110:199 handoff note
- **Notes:**
  - Both modes preview the same passage. Memorize hides the text during recall; Declare keeps it visible.
  - Declare is the suggested default for unfamiliar verses. Never switch the user to the harder mode automatically.
  - Only unassisted recall can count toward mastery; both modes count toward wake-up progress.
  - **Declare is reading the original Bible text, not the paraphrased confession.** An optional confession can follow after the alarm is stopped.
  - Offer emergency dismissal and mic-error recovery in the ringing flow.
- **Components:** Recital Mode V2 / Memorize and Declare × selected and unselected (110:3, 110:21, 110:38, 110:54).
- **App has:** Declare and Memorize, with the prompt "How will you engage?" (AlarmEditSheet).
- **Route:** inside `AlarmEditSheet`.
- **Copy:** the subtitle "Choose how you will speak Scripture at wake-up" assumes speech. The app has "Can't speak? Type instead" (`alarmRecital.cantSpeak`); mention it here.
- **Not drawn:** mic denied.

### 113:2 "41 — Choose Scripture / Wake to the Word"
- **Frames:**
  - 113:35 browse: reference search, theme chips, "From My Scriptures", suggested, switch to pathway
  - 113:101 reference results
  - 113:155 confirm passage (full text, "2 verses · 25 words", mode)
  - 113:195 no match
  - 113:235 handoff note
- **Components:** Choose Scripture / Passage row in Saved, Suggested, Single verse and Longer passage variants (113:3 to 113:27).
- **Notes:**
  - Supports abbreviations and ranges.
  - **No AI-invented verse text.**
  - Shows the translation and previews the full text.
  - Caches the verified passage for offline recital, and never silently replaces a missing passage.
  - Tells apart invalid reference, no matches, loading and network failure.
  - Selection earns no XP.
- **Data:** reference parser, `engwebp` verse store, the user's saved Scriptures, curated themes.
- **App has:** "Choose a Verse" in AlarmEditSheet, `features/learn/alarmVerses`, `alarmVerseEditionLabel()`.
- **Route:** inside `AlarmEditSheet`; Figma makes it a screen of its own.
- **Not drawn:** loading, network failure.
- **Translation picker:** "KJV ▾" must go (D-008).

### 119:2 "42 — Choose Pathway / Wake with purpose"
- **Frames:**
  - 119:3 active pathway ("Foundations · Day 3 of 7 · Romans 8:1")
  - 119:62 preview of another pathway
  - 119:111 handoff note
- **Notes:**
  - Link the active pathway, or a different one explicitly; never switch it globally without the user's action.
  - **Resolve and cache the verse, translation and mode before the alarm rings.** If offline, keep the last cached passage and say so.
  - Dismissing the alarm alone never advances the pathway.
- **Data:** pathways, the user's active pathway and its next eligible passage, the offline cache.
- **App has:** the Learn journey and the native cache (`ring.cached.spec.passage`). Whether the alarm can follow a pathway needs checking (it isn't visible in AlarmEditSheet's strings).
- **Route:** new, inside the editor.
- **Not drawn:** the "using last saved passage, offline" disclosure, a no-active-pathway state.

### 121:143 "43 — Wake-Up Checks / Choose your challenge"
- **Frames:**
  - 121:144 two selected (Typing and Math)
  - 121:210 none selected
  - 121:270 handoff note
- **Notes:**
  - Multi-select in the fixed order Typing, Math, Devotional; none is allowed.
  - No XP for setting up or passing checks.
  - Offer an accessible alternative when the camera or keyboard can't be used, and keep the emergency stop.
  - Bible photos are not kept, and permissions are explained when they're needed.
- **Copy:** "Get awake. Then speak." and "Optional steps before your Scripture recital." The footer "2 selected · Scripture recital required" is **S4**.
- **App has:** Typing, Math and Devotional; "About wake-up checks" (`components/WakeUpCheckSheet.tsx`); math difficulty.
- **Route:** `components/WakeUpCheckSheet.tsx` plus the checks section of AlarmEditSheet.
- **Not drawn:**
  - the D-027 rule (photo falls back to math; Stop after 3 tries or 2 min)
  - math difficulty
  - "checks keep the alarm ringing until done" (D-024), which users should be told when choosing checks
  - whether typing has a place in the fallback chain (D-027 names only math and photo)

### 121:450 "44 — Alarm Sounds / Sound of morning"
- **Frames:**
  - 121:451 select
  - 121:510 preview playing
  - 121:569 handoff note
- **Notes:**
  - Play and stop are separate from choosing. The preview stops when the user leaves the screen or another preview starts.
  - Don't imply the preview volume equals the ringing volume; the device settings decide.
  - Bundle or download the sound before scheduling, with a clear fallback.
  - "Previewing does not schedule an alarm."
- **Sample sounds:** Morning birds, Summer Breeze, Gentle Sunrise, Classic alarm. Names must match the bundled list (`constants/alarmSounds`).
- **Route:** the "Alarm Sound" section of AlarmEditSheet.
- **Safety:** the preview must never play the alarm through the ringing path. See the memory rule "no alarm audio in previews"; that applies to web previews of the ringing screen, not to this picker.
- **Not drawn:** a sound that fails to load.

### 119:123 "45 — Alarm Ringing / Morning arrival"
- **Frames:**
  - 119:124 Scripture alarm: "GOOD MORNING", the time, "Morning wake", task card "Typing check → Scripture recital", "Begin wake-up", "Snooze 5 min", small Stop link
  - 119:161 normal alarm: "Dismiss alarm", Snooze, Stop link
  - 119:199 snoozed: "Rings again 6:35", "4:32 remaining", "Wake up now", "Cancel snooze"
  - 119:236 handoff note
- **Notes:**
  - These are in-app screens after the native alarm opens the app. The OS controls are separate, and the app never promises to override system dismissal.
  - Begin leads to the checks and then the recital.
  - Snooze is rescheduled natively.
  - Always offer an accessible stop. Emergency stop gives no Scripture credit. No paywall.
- **Assets:** Ark art, the dove standing by a nest. The app deliberately uses the **sleeping still, never Rive** here, so the screen never depends on the companion.
- **Data:** label, time, verse and mode, checks, snooze length, type.
- **Route:** `app/alarm/ringing.tsx`.
- **Conflicts:** S1, S7, S8, S9, S10, S12.
- **Not drawn:**
  - the big hold-to-stop button
  - "Stop only" while loading
  - the test badge
  - "Another alarm is ringing"
  - the crash fallback
  - the Good morning state after Stop
- **Snoozed screen (119:199):** a new idea, and "Cancel snooze" must cancel the native schedule.

### 121:2 "46 — Wake-Up Challenge / Ready for the Word"
- **Frames:**
  - 121:3 typing (Step 1 of 3)
  - 121:39 math ("8 + 7")
  - 121:75 devotional camera ("No photo retained by default")
  - 121:107 camera unavailable ("Use typing instead", "Open camera settings")
  - 121:131 handoff note
- **Notes:**
  - Use only the selected checks, validated on the device, with retry feedback that never shames.
  - Live camera only after permission, with no face data or stored image.
  - Fallback is an equivalent accessible check or an emergency stop.
  - No XP for checks. A skipped check is never marked complete.
- **Components:** 3-part step bar, challenge card, "Up next" card, primary button, text links.
- **Route:** `components/recital/WakeUpCheckFlow.tsx` with `WakeUpPhraseTyping`, `MathChallenge` and `DevotionalCamera`.
- **Conflicts:** S1, S2, S5, S6, S11.
- **Not drawn:** the math-fallback banner, the "Having trouble?" Stop state, the save-error retry.

### 121:282 "47 — Scripture Recital / Speak the Word"
- **Frames:**
  - 121:283 Declare, ready ("Final step · Scripture", "Psalm 23:1 · KJV", "Microphone activates only when tapped")
  - 121:318 Memorize, ready (text hidden, "Switch to Declare")
  - 121:356 listening
  - 121:408 retry (72% match against an 85% threshold)
  - 121:438 handoff note
- **Notes:**
  - The existing speech-match engine decides. Handle noise and a denied mic.
  - Use the cached verified passage, and never trap the user behind a network failure.
  - No rewards for tests or emergency stops.
- **Route:** `components/recital/RecitalFlow.tsx`, `ReciteVisible`, `ReciteFromMemory`, `TryAgain`, `TypedRecital`.
- **Conflicts:** S1, S2, S3, S11.
- **Fix:** draw this flow as happening **after** the alarm is silenced. It would then need only a "Done for now" exit, not a Stop.
- **Not drawn:** "Can't speak? Type instead", mic denied, a speech-engine error.

### 121:581 "48 — Wake-Up Celebration / A morning win"
- **Frames:**
  - 121:582 Scripture wake-up done: "You woke with the Word!", 1 passage, +20 XP, "Today's Wake goal complete"
  - 121:635 streak reveal
  - 121:677 companion growth
  - 121:714 journey milestone ("Seven mornings")
  - 121:757 **test only**: "TEST ALARM COMPLETE", 0 XP, "No XP, streak or wake-up credit added."
  - 121:810 handoff note
- **Notes:**
  - A celebration router.
  - Rewards come from committed idempotent results, never a second award on Continue. Count passages actually recited, and never infer punctuality.
  - Rive animation with a reduced-motion version; Continue is available immediately.
  - **Normal or emergency stops never count as Scripture practice**; they go to a simple completion screen.
- **App has:** `components/recital/AlarmSuccess.tsx` and `StreakCelebration.tsx`. `RecitalFlow` skips settling the award for tests (`isTest`).
- **Route:** those components; `app/(activity)/results.tsx` could be shared.
- **Not drawn:**
  - the simple Good morning completion after a normal or emergency stop (the notes mention it)
  - the "syncing" state (XP not yet confirmed)

### 121:847 "49 — Alarm Troubleshooting / Make sure it rings"
- **Frames:**
  - 121:848 overview: permission ✓, schedule "Scheduled locally" ✓, sound "check device volume", mic and camera, "Run a test alarm", "Testing never adds XP or streak credit"
  - 121:908 permission blocked: "Action needed", "Not confirmed", "Open device settings"
  - 121:968 test result: "Did you hear the alarm?", "Yes / No, help me fix it", "A successful test does not guarantee all future alarms will ring."
  - 121:993 handoff note
- **Notes:**
  - Use native capability checks and settings links for each platform.
  - Show only verified status, or "unknown"; never a blanket green guarantee.
  - Tell apart the saved alarm and the actual native schedule.
  - Use a real test alarm with a clear Stop and a test label.
  - Report diagnostics only with consent, and send no audio or photos.
- **Data:** permission state (AlarmKit authorisation, Android exact-alarm and full-screen permissions), the native scheduled-occurrence check, notification and DND status where available.
- **Route:** new. Nearest today: `app/onboarding/alarm-permission.tsx` and `AlarmPermissionBanner`.
- **Not drawn:**
  - iOS below 26 ("Alarms need iOS 26")
  - Android full-screen-intent and battery-optimisation rows
  - a "scheduling failed" row with a retry button
  - an "unknown" status

---

## 6. Route map

| Figma page | Use | App route or component |
|---|---|---|
| 71:2, 73:2 (V2) | Confess hub | **new** (today: Learn → `app/(activity)/confession/[confession].tsx`) |
| 75:2, 86:2 | Confession session | `app/(activity)/confession/[confession].tsx` + `features/learn/confession/ConfessionFlow.tsx` (extend) |
| 77:16 | Explore collections | new |
| 80:2, 81:2 (V2) | Confession pathway | new |
| 83:2 | Collection details | new |
| 88:2 | Completion | ConfessionFlow done state / `app/(activity)/results.tsx` |
| 91:2 | Saved confessions | new |
| 94:2 | Meditation | new (scope decision) |
| 96:2, 103:2 (V2) | Alarms home | `app/(tabs)/alarms/index.tsx` |
| 99:2, 107:2, 110:2 (V2), 113:2, 119:2, 121:450 | Alarm editor and sub-pickers | `components/AlarmEditSheet.tsx`, `app/(tabs)/alarms/new.tsx`, `app/(tabs)/alarms/[alarmId].tsx` |
| 121:143 | Wake-up checks picker | `components/WakeUpCheckSheet.tsx` + AlarmEditSheet |
| 119:123 | Ringing | `app/alarm/ringing.tsx` (in-app only; the iOS AlarmKit system UI can't be designed) |
| 121:2 | Checks while ringing | `components/recital/WakeUpCheckFlow.tsx`, `MathChallenge`, `WakeUpPhraseTyping`, `DevotionalCamera` |
| 121:282 | Recital | `components/recital/RecitalFlow.tsx`, `ReciteVisible`, `ReciteFromMemory`, `TryAgain`, `TypedRecital` |
| 121:581 | Wake-up celebration | `components/recital/AlarmSuccess.tsx`, `StreakCelebration.tsx` |
| 121:847 | Troubleshooting | new (related: `app/onboarding/alarm-permission.tsx`, `features/home/AlarmPermissionBanner.tsx`) |
