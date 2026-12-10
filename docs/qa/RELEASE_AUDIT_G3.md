# Release-blocker audit, G3 (BW-G3-03)

| | |
|---|---|
| Owner | A8 QA (independent) |
| Date | 2026-12-10 |
| Code audited | `main` at `9e1f874` (the new ringing screen, #82, included) |
| Backend audited | NEW project `jxyevrzlzyekmbqyiloq`: read-only catalog queries inside `begin…rollback`; 0 auth users before and after. The old project was not touched |
| Loop tests | [PR #83](https://github.com/biblewake/mobile-app/pull/83): migrations 001–023 and the full loop in a throwaway Postgres in CI |

This audit checks every G4 release blocker ([EXECUTION_PLAN §2](../product/EXECUTION_PLAN.md#g4-release-candidate)) and every rule in §4. It is a code and schema audit. On-device behavior is BW-G3-01's job, so anything that can only be seen on a device is marked **unverified**. Paths are relative to `artifacts/mobile/` unless they start with `supabase/`, `docs/` or another repository folder.

Each item is marked:
- **Pass:** the code does what the rule asks, with evidence.
- **Gap:** the code breaks the rule, or could. Each gap has an ID, and A0 routes the fix.
- **Unverified:** it can't be settled from code alone.

## Summary

| Blocker or rule | Result | Gaps |
|---|---|---|
| G4: an alarm that fails to ring or can't be stopped | **Gap** | QA-01, QA-02, QA-11 |
| G4: data loss | Pass in code; on-device unverified | QA-09 (minor) |
| G4: reward corruption | **Gap** | QA-03, QA-04 |
| G4: privacy or auth breach | **Gap** | QA-07, QA-08, QA-09, QA-10 |
| G4: unapproved Scripture content | **Gap** | QA-05 |
| G4: misleading billing | Pass (everything free, D-011) | — |
| Rule 1: Scripture from the `engwebp` seed only | **Gap** | QA-05 |
| Rule 2: alarm safety | **Gap** | QA-01, QA-02, QA-11 |
| Rule 3: translation-ready | **Gap** | QA-06 |
| Rule 4: placeholders | Pass | — |
| Rule 5: the NEW project only | **Gap** | QA-10 |
| Rule 6: rewards settled on the server, once | **Gap** | QA-03, QA-04, QA-12, QA-13 |
| Rule 7: privacy | **Gap** | QA-07, QA-08, QA-09 |
| Rule 8: story boundaries | Pass (the copy is still placeholder) | — |

## Gap list, for A0 to route

The suggested owner is from EXECUTION_PLAN §3. Severity: **P0** blocks release; **P1** must be fixed before G4; **P2** is hygiene.

| ID | Sev | Gap | Evidence | Suggested owner |
|---|---|---|---|---|
| QA-01 | P0 | **The math and photo wake-up checks have no way back to Stop while the alarm keeps ringing.** Under D-024, a slide to stop with checks configured leaves the sound on (`stopRingingNow: false`). The typing check can go back to the ringing screen; `MathChallenge` and `DevotionalCamera` get no `onClose`. The photo check needs camera permission and a network call to verify the photo, so a user who is offline or has denied the camera is stuck in the app with the alarm ringing. Only native Stop is left: the Android notification action, or iOS AlarmKit's system UI, which may not be reachable while the app is in front (unverified) | `lib/alarmStopPath.ts:48-49`; `components/recital/WakeUpCheckFlow.tsx:70-76`; `components/recital/DevotionalCamera.tsx:91, 172-180`; `services/devotionalService.ts` | A3 + A5 |
| QA-02 | P1 | **React Native `<Modal>` windows and the native paywall can sit above the ringing route.** Pushing `/alarm/ringing` doesn't close an open Modal, which is a separate native window. The RevenueCat paywall is never cancelled. It is dormant while everything is free, but it comes back with premium. Nothing closes or suppresses these when a ring starts, and no test covers it | `components/AlarmEditSheet.tsx:1497`; `components/AlarmPermissionSheet.tsx:124`; `components/BottomSheet.tsx:94`; `components/ui/Sheet.tsx:63`; `app/paywall.tsx:65, 87-88`; `app/(tabs)/me/settings/index.tsx:252` | A5 (+ A3 for a native check) |
| QA-03 | P0 | **The legacy client reward writers are still live, alongside settlement.** This is the "two streak writers" bug that settlement was built to remove (settlement contract, "One writer"). `RecitalFlow` still calls `recordWakeEvent`, which writes `wake_history`, `verse_stats` and `streaks`. `AlarmContext` computes its own streak with UTC dates (`toISOString().split("T")[0]`) and upserts `streaks`. `AuthContext` migrates a local streak into `streaks`. Me → Progress shows that local and legacy streak, so it can disagree with Home's server streak | `components/recital/RecitalFlow.tsx:15, 133`; `lib/wakeHistory.ts:60, 88, 110, 145-179`; `context/AlarmContext.tsx:355, 425-470, 555-575`; `context/AuthContext.tsx:224`; `app/(tabs)/me/progress.tsx:104, 121, 204`; `hooks/useInsightsData.ts:94-103` | A1 + A5 |
| QA-04 | P1 | **The legacy tables are still client-writable on the NEW project.** The settlement contract says to revoke client `insert`, `update` and `delete` on `streaks`, `wake_history` and `verse_stats`. On `jxyevrzlzyekmbqyiloq` each still has a `for all` policy for `authenticated` and INSERT, UPDATE and DELETE grants. Any signed-in client can write its own "streak" and Insights rows. The revoke has to wait until QA-03 removes the writers, or the legacy screens will fail loudly | `pg_policies`: "Users can manage own streak", "… own verse stats", "… own wake history" (cmd ALL); `information_schema.role_table_grants` (query below) | A1 (migration 025+, after QA-03) |
| QA-05 | P0 | **Non-WEB and AI-generated verse text in live alarm flows.** The live alarm editor uses a hard-coded NIV list (`BIBLE_VERSES`, 25 entries, some with wrong references or cut-off text). It also uses the `verses` Edge Function, which asks `gpt-4o-mini` for the full verse text and is **deployed and ACTIVE** on the NEW project. That text is saved as `alarm.verseText`. The ringing screen recites it and labels it with `preferred_translation`, which defaults to "NIV". So even the onboarding alarm, which holds WEB text, can carry an "NIV" label. The Android alarm notification shows the same text. Settings still offers NIV, ESV, KJV, NKJV, NLT, CSB and AMP. REPO_INVENTORY already marks the `verses` function and the verse list for deletion | `constants/verses.ts:7-31`; `components/AlarmEditSheet.tsx:28, 309, 367, 385, 587, 1031, 1057, 1139`; `services/verseService.ts:20-51`; `supabase/functions/verses/index.ts:58-70, 103, 146`; `app/alarm/ringing.tsx:102, 340-341`; `plugins/kotlin/alarm/AlarmService.kt:105`; `app/(tabs)/me/settings/index.tsx:40`; `list_edge_functions` → `verses` ACTIVE | A2 (content) + A5 (editor); A1 to undeploy `verses` |
| QA-06 | P1 | **Hard-coded user-facing text that the lint rule can't see.** The rule only covers the rebuild folders. It skips three live legacy screens and all of `components/` except `components/ui/`. It only checks JSX, so `Alert.alert` and plain strings get through. Examples: "Insights", "Day Streak" and "MEMORIZED VERSES" in Progress; English `Alert.alert` calls in AuthContext, alarms, settings and ReciteFromMemory; "Couldn't save your progress. Tap to retry." on the live wake-up check screen; "Morning Alarm" from onboarding; Android channel name and description. On iOS, AlarmKit gets `title = "Bible Wake"` and no `stopButtonLabel` or `snoozeButtonLabel`, so the system alarm buttons fall back to the library's English text. Android's notification text does go through string resources (pass) | `eslint.config.js:16-35`; `eslint-rules/no-hardcoded-text.js`; `app/(tabs)/me/progress.tsx:138, 148, 191, 318`; `context/AuthContext.tsx:686, 726, 748, 780, 800`; `components/recital/WakeUpCheckFlow.tsx:57`; `components/recital/ReciteFromMemory.tsx:116`; `features/onboarding/finish.ts:65`; `lib/alarmScheduler.ts:52-53`; `lib/alarmKitScheduler.ts:333` | A5 (+ A3 for AlarmKit labels) |
| QA-07 | P1 | **The legacy `api-server` logs transcripts.** Its Deepgram route logs the recognized speech at info level and has no auth check. The app now uses the Supabase `transcribe` function and nothing calls this route, but it breaks rule 7 wherever it is deployed | `artifacts/api-server/src/routes/deepgram.ts:47, 55` | A0 (delete per REPO_INVENTORY) |
| QA-08 | P1 | **Voice recordings stay on the device.** After transcription the recorder's `.m4a` file is never deleted; only the reference is cleared. Devotional photos, by contrast, are deleted | `hooks/useVoiceRecorder.ts:135, 148, 234, 252`; compare `components/recital/DevotionalCamera.tsx:29` | A2 |
| QA-09 | P2 | **A latent transcript column, and raw error logging.** `wake_history.recital_transcript` still exists and `recordWakeEvent` writes it. The only caller passes `null` today. Several places log whole Supabase or auth error objects, whose messages can echo the values that were sent (for example, the profile update). None logs content directly | `supabase/migrations/001_schema.sql:105`; `lib/wakeHistory.ts:73`; `app/_layout.tsx:82`; `context/AuthContext.tsx:723, 777, 799, 817`; `context/AlarmContext.tsx:338-378`; `hooks/useInsightsData.ts:195` | A1 (drop the column with QA-04); A5 (logging) |
| QA-10 | P1 | **iOS associated domains point at the old project.** `app.json` declares `applinks:cmaysraaclfvofiynctl.supabase.co`, so auth links (magic link, password reset, OAuth return) would go to the old project's domain, and the NEW one isn't declared. `.replit` also still sets the old URL. The app's Supabase URL comes from env (`lib/supabase.ts:53`), so data calls are fine | `app.json:29`; `.replit:105` | A5 / A0 (config) |
| QA-11 | P2 | **The other alarm-path edges.** (a) A second ring during the checks or the recital is ignored: `useNativeRingingSession` skips it, and those phases show no in-app Stop, so only native Stop silences it. (b) A crash on the ringing screen swaps the whole app for `ErrorFallback`, which offers only Restart; native Stop still works. (c) Cold start waits up to 1.5 s for fonts before anything renders. (d) The recital and checks read the JS alarm list, not native state plus `RingingState.cached` (native-alarm contract §4.8). Stop itself is unaffected. (e) Doc drift: `native-alarm.md` §10 still lists gaps that are built, and `AlarmEngine.kt:90` reports `maxRingSeconds` as null while `BibleWakePackage.kt:71` reports 600 | `features/alarm/useNativeRingingSession.ts:26`; `app/_layout.tsx:483, 487`; `components/ErrorFallback.tsx`; `components/ui/theme.tsx:61`; `app/alarm/ringing.tsx:131, 355`; `docs/contracts/native-alarm.md:263-267` | A3 + A5 |
| QA-12 | P1 | **No settled activity reaches the companion.** Nothing in the app turns a settled lesson, review, recital or confession into `activity_settled`, `activity_settled_milestone` or `growth_stage_changed`. Only flights (`companionStore.ts`) and onboarding send companion events. So the dove never cheers, celebrates a 7-day streak or grows when its stage changes, and the loop's last step is missing. PR #83's `reactionPlan()` is the reference: keyed on the queue's `firstDelivery`, no reaction while pending, a confession nods, and a test ring gets nothing | `features/companion/companionStore.ts:177, 181, 245`; `features/companion/FlightReturnScreen.tsx:113`; `features/companion/OnboardingSteps.tsx:109`; `features/home/useServerHome.ts:38-40` (reloads Home, sends no companion event); `supabase/tests/loop-integration.mjs` (`reactionPlan`) | A4 + A5 |
| QA-13 | P2 | **A milestone whose first answer was lost is never celebrated.** Settlement rule 2 returns `milestones: []` on a replay. If the response that first reached a milestone (a 7-day streak, a growth stage, a level) is lost, the replay is the device's first look at it, so the celebration never plays. The stage still shows, because `companion.growthStage` is current. The server stored the milestones in `activity_settlements.response`, so a replay could return them with a flag. This is a contract decision | `docs/contracts/reward-settlement.md` "Idempotency" rule 2; PR #83 scenario "a lost answer on a milestone day" | A0 (contract) + A1 |

The 0 users check, and the legacy-table query behind QA-04, ran on the NEW project inside `begin…rollback`:

```sql
begin;
select json_build_object(
 'policies', (select json_agg(json_build_object('t', tablename, 'p', policyname, 'cmd', cmd, 'roles', roles))
              from pg_policies where schemaname='public' and tablename in ('wake_history','streaks','verse_stats')),
 'grants', (select json_agg(distinct table_name || ':' || privilege_type) from information_schema.role_table_grants
            where grantee='authenticated' and table_schema='public'
              and table_name in ('wake_history','streaks','verse_stats') and privilege_type in ('INSERT','UPDATE','DELETE')),
 'migrations_last', (select max(version) from supabase_migrations.schema_migrations),
 'auth_users', (select count(*) from auth.users)) as r;
rollback;
-- policies: streaks / verse_stats / wake_history, each "Users can manage own …", cmd ALL, role authenticated
-- grants: INSERT, UPDATE and DELETE on all three; migrations_last 20261210082928; auth_users 0
```

## G4 release blockers

### An alarm that fails to ring or can't be stopped: gap (QA-01, QA-02, QA-11)

**Pass:**
- **The gate:** the root gate checks the alarm session before access, onboarding or auth. While the layer is `alarm`, nothing redirects or covers it (`app/_layout.tsx:214-218`; `lib/rootGate.ts:84-91`). The ringing screen registers its session in a layout effect, before the gate runs (`features/shell/alarmSession.ts:76-84`). The Stack is always mounted and the gate is only an overlay (`app/_layout.tsx:373-411`).
- **Stop:** the in-app Stop is a 1-second press-and-hold, on screen from the first frame, with a one-step action for screen readers (`app/alarm/ringing.tsx:409-439`). It waits only on `nativeAlarm.stop`, which never rejects and falls back to `emergencySilence` (`features/alarm/nativeAlarm.ts:123-136`). No network, sign-in, microphone, settlement, companion or Rive is involved (the dove is a static image, `ringing.tsx:379`).
- **Offline, or no alarm record:** Stop goes straight Home (`lib/alarmStopPath.ts:45-47`).
- **The recital never blocks:** the sound stops when the recital starts (`ringing.tsx:240-244`). Settlement is fire-and-forget (`components/recital/RecitalFlow.tsx:189`). With the microphone denied, the user can type instead (`components/recital/ReciteFromMemory.tsx:192-222`).
- **Cold start and links:** the alarm link is handled before anything else (`lib/incomingLink.ts:144-156`; `app/+native-intent.tsx:11-24`). The ring is also found without a link: AlarmKit's payload, the Android notification and `useNativeRingingSession` (`app/_layout.tsx:296-348`). The legacy `app/alarm-ringing.tsx` is gone, and its link form maps to `/alarm/ringing` (`lib/incomingLink.ts:80-89`).
- **Android native:**
  - Stop and Snooze notification actions, a re-post if swiped away, and a 600-second cap (`AlarmService.kt:126-128, 144, 178`; `AlarmReceivers.kt:36-50`).
  - A reconcile on boot, locked boot, update, and time and zone changes (`AlarmReceivers.kt:53-75`; `withBootReceiver.js:67`), with device-protected storage (`AlarmStore.kt:28`).
  - The ringing screen shows over the lock screen (`withBootReceiver.js:191-216`).
- **iOS native:** stop reads only AlarmKit's alerting state (`features/alarm/iosBridge.ts:16`).
- **Access:** `ACCESS_MODE = "all_free"`, and the alarm modules never import access (`lib/access.ts:13-28`; `lib/access.test.mjs`).
- **Tests:** `lib/rootGate.test.mjs`, `alarmStopPath.test.mjs`, `access.test.mjs`, `accessGate.test.mjs`, `incomingLink.test.mjs`, `wakeUpChecks.test.mjs`, `androidRegressions.test.mjs`, `lib/alarm/*.test.mjs`.

**Unverified, needs a device (BW-G3-01):** whether it rings after a kill, a reboot, offline, across DST and through an audio interruption, and whether iOS AlarmKit's system Stop can be reached with the app in front (this matters for QA-01).

### Data loss: pass in code; on-device unverified

- **Pass:**
  - The settlement queue writes to storage before any network call, survives a restart, and leaves only on `settled` or a non-retryable rejection (`features/settlement/queue.ts`). PR #83 tests this through restarts, offline periods and lost answers.
  - Settlement is one transaction that rolls back on any error.
  - Account deletion cascades (`supabase/migrations/002_delete_user_rpc.sql`, `on delete cascade` in 015 and 016).
- **Unverified:** that the queue survives on a device (AsyncStorage) across an OS kill. QA-09 is the only nearby item, and it is about privacy, not loss.

### Reward corruption: gap (QA-03, QA-04)

- **Pass (server):** PR #83 runs the real SQL. A retried request pays once (two lost answers, three sends, one ledger line). One occurrence from two concurrent devices pays once. A test ring earns nothing and makes no Insights row. A pass after a failure pays once and keeps the best outcome. The late flight claim gives no XP or energy, and no streak. Milestones are reported once. Balances equal the ledger every time.
- **Pass:** all of `supabase/tests/sql/*.test.sql` pass on plain Postgres (PR #83 runs them in CI from now on), including 015's order-independence and Insights-bound checks.
- **Gap:** the client still writes its own streak and Insights rows (QA-03), and the server still lets it (QA-04).

### Privacy or auth breach: gap (QA-07, QA-08, QA-09, QA-10)

- **Pass:**
  - Settlement evidence is scores only: no audio, no transcript (`lib/contracts/reward-settlement.ts:113-128`; `features/settlement/requests.ts`).
  - The `transcribe` function keeps nothing and logs nothing, and checks the JWT.
  - `verify-devotional-photo` runs with `verify_jwt: false` but checks the bearer token against `/auth/v1/user` itself (`supabase/functions/verify-devotional-photo/handler.ts:71-81`).
  - Only the public content tables are readable by `anon` (`012_content_schema.sql:168-185`). Every settlement, Home, companion and learning RPC is granted to `authenticated` only. The analytics outbox is closed to clients (`017:46`; `018`).
  - No service-role key or secret is in client code.
- **Unverified:** RLS on legacy migrations 001–011 was not fully re-read beyond QA-04's tables.

### Unapproved Scripture content: gap (QA-05)

See rule 1.

### Misleading billing: pass

- `ACCESS_MODE = "all_free"` (D-011). RevenueCat is never configured.
- The Settings upsell only shows when `isBillingActive()` (`app/(tabs)/me/settings/index.tsx:472`). `/paywall` is reachable only from the root gate in premium mode.
- The "Snooze Protection" copy from the old bug list appears only in `components/WakeUpCheckSheet.tsx`, and snooze exists now.
- **Unverified:** that existing subscribers are unaffected. That needs D-011's plan for existing subscribers.

## §4 rules

### 1. Scripture from the `engwebp` seed only: gap (QA-05)

- **Pass:**
  - Learn, review and confession read `RELEASE_EDITION = "engwebp"` (`features/learn/content.ts:22`). The seed is built from the eBible.org USFM files (`supabase/seed/build-content-seed.mjs`; `supabase/tests/content-seed.test.mjs`).
  - The onboarding first alarm takes its verse from the seeded bundle (`features/onboarding/finish.ts:40-44, 66-67`).
  - Confessions always show "Paraphrase of {{ref}}" (`features/learn/ConfessionBody.tsx:25-28`; `locales/en/common.json:566-567`), and every fixture confession is `"kind": "paraphrase"`.
  - The NIV and KJV mentions in `fixtures/content/unit-01-gods-love.json:156, 413` are scoring notes, not verse text.
- **Gap:** QA-05. The live alarm editor and its GPT lookup, the NIV label on the ringing screen, and the translation pickers.

### 2. Alarm safety: gap (QA-01, QA-02, QA-11)

See the first G4 blocker. Onboarding and the paywall never redirect away from a ringing alarm (pass). The gaps are about overlays and the check screens, not routing.

### 3. Translation-ready: gap (QA-06)

- **Pass:**
  - The lint rule and `lib/i18nLint.test.mjs` cover the rebuild folders.
  - Android alarm notification text goes through string resources (`plugins/withBootReceiver.js:46-52`).
  - Settlement stores UTC instants plus the device's IANA zone, and computes the local date on the server (PR #83's time-zone scenario).
  - The dove's view model has no string properties (`lib/contracts/companion.ts`).
- **Gap:** QA-06.
- **Unverified:** no text in the art or Rive files (D-009). Alarms store the local wall-clock time on purpose (native-alarm contract), which is right for an alarm and so is not a gap.

### 4. Placeholders: pass

- The dove art was approved in D-022 (`COMPANION_ASSET.isPlaceholder: false`).
- The story templates are `draft` and use i18n keys only (`fixtures/story/release-1-ark.json`).
- The final story set and its reviewed copy are founder inputs (EXECUTION_PLAN §6).

### 5. The NEW project only: gap (QA-10)

- **Pass:**
  - The app's Supabase URL comes from env (`lib/supabase.ts:53`).
  - Migrations, tests and CI target the NEW project or a throwaway Postgres (PR #83).
  - This audit only queried `jxyevrzlzyekmbqyiloq` (checked with `get_project_url`).
- **Gap:** QA-10, the iOS associated domains and `.replit`.

### 6. Rewards settled on the server, counted once: gap (QA-03, QA-04, QA-12, QA-13)

- **Pass:**
  - Home's streak, goal rings, flight chip and next step come from `get_home_state()` only (`features/home/useServerHome.ts`; `lib/home/goals.ts`; `lib/flight/homeFlight.ts`).
  - The queue shows `pending` with no number and no reaction.
  - PR #83 tests the whole path on the real SQL.
- **Gap:** QA-03 and QA-04, the legacy writers and the Me → Progress screen. QA-12, the companion never reacts to a settled Scripture activity. QA-13, a lost first answer loses its celebration.

### 7. Privacy: gap (QA-07, QA-08, QA-09)

- **Pass:**
  - The analytics hold (D-026) is enforced on both sides. On the client, `features/analytics/index.ts:46-50, 121, 142, 167` sends nothing without `EXPO_PUBLIC_MIXPANEL_TOKEN`. On the server, the sender needs both the Vault token and `MIXPANEL_PROJECT_SECRET` (`024_analytics_outbox_schedule.sql`; `supabase/functions/analytics-outbox-sender/handler.ts:318`).
  - Forbidden properties (email, name, `companion_name`, `user_id`, transcript, audio, text…) are stripped on both sides (`lib/analytics/clientEvents.ts:33`; `handler.ts:24-47`). `companion_named` carries only `is_rename`.
  - Recording errors are scrubbed (`lib/voiceRecordingStartup.ts:28`).
  - The Kotlin logs carry fixed messages, and `verseText` is never logged.
- **Notes:**
  - Outbox rows are still written during the hold. They hold `time_zone` and `local_date`, no content.
  - `mixpanel-react-native` is a dead dependency.
  - `.replit` tracks the public RevenueCat SDK keys.
- **Gap:** QA-07, QA-08, QA-09.

### 8. Story boundaries: pass

- In `locales/en/common.json:340-436`, the dove is an ordinary animal: it watches the water, flies, and brings back a feather. It never speaks as God or the Spirit.
- Scripture sits under "From Scripture" (`common.json:395`), apart from the story.
- "Sleepy" comes from the time of day, not from missed days (`lib/contracts/companion.ts:209`). No missed-day copy saddens the dove.
- The flight rules read no dates, so the story pauses and resumes (flight contract §3). PR #83's late claim shows a claim three days later still settles with its keepsake.
- The story never gates Scripture: Home puts today's passage before a returned flight (`lib/home/nextStep.ts`; PR #83).
- **Unverified:** the final reviewed stories (founder input).

## What the loop tests cover (PR #83)

| Scenario | Proves |
|---|---|
| Offline queue, then sync | Durable queue, no reaction while pending, credit to the day it was done, `at_risk`, the cap per attributed day |
| The same request retried twice | Paid once; one ledger line and one settlement row; the replay keeps the original award; one request for two taps; `session_conflict` for a changed body |
| Time-zone change | London's day counts on Home; a late Chicago confession goes to Monday; the stored zone follows the latest completion |
| Test ring | Nothing earned, counted, stored in Insights or celebrated |
| Two devices, one occurrence | Concurrent connections: one reward, one occurrence row, one cheer; a pass after a failure |
| Flight claimed late | `not_returned_yet` before the server clock says it's back; `back` chip and the landing once; a late claim settles with no XP and no streak; a second claim is `already_claimed` |
| Duplicate milestone | 7-day streak and growth stage once; replays and later activities never repeat them; one `intro_claimed` across two devices |
| Lost answer on a milestone day | Records QA-13 as it is today |

**Not covered, needs a device (BW-G3-01):** permissions denied, a reboot, audio interruption, a real AsyncStorage queue across an OS kill, and AlarmKit's system UI.
