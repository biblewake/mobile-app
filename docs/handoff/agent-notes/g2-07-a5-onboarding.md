# BW-G2-07 (A5 frontend) hand-over: complete

Status 2026-12-10:
- **Merged:** onboarding #56, Home #60, `HomeState.today` #69.
- **Approved, waiting for CI:** goal rings #73.
- **From other sessions:** the streak pill #61, the Journey #64 and the Home scene fix #66.

Follow-up: #78 (open) adds the Next Step `confessToday`, placed after today's passage and before the dove. It needs the user to have chosen Confess and `today.confess` to be exactly `false`. It confesses the furthest finished passage, or else today's passage.

G3 follow-ups: #95 (open, branch `claude/g3-qa-followups`) covers:
- **QA-03:** `lib/progress/serverState.ts` gives per-user Progress state plus `status`/`retry`; the celebration requires `rewarded`; the RecitalFlow timer is cleaned up.
- **QA-02:** the paywall guard is inside `presentRemotePaywall`'s present step; `features/shell/alarmSafeAlert.ts` is used for every `Alert.alert` (the recital is exempt); the test is widened.
- **QA-04:** the test checks `private.delete_user`.
- #87 (QA-05) may conflict in `settings/index.tsx`.

## Where things live
- **Onboarding** (`app/onboarding/**`, `features/onboarding/**`):
  - 12 steps in `ONBOARDING_STEPS` order. `/onboarding` resumes from the draft's `lastStep`.
  - Welcome's "I already have an account" (`SignInSheet`) starts the returning-user short flow: meet, name, intro flight, then the finish.
  - `finish.ts` keeps the legacy safety steps:
    - the alarm is created once (`alarmCreatedRef`), and on Android a failed schedule stops the finish with a retry
    - `startFreeTrial` runs before `completeOnboarding`
    - best effort: `set_companion_name` and `display_name`
    - it saves the chosen pillars (`features/home/pillars.ts`)
  - Analytics: `features/onboarding/analytics.ts` sends `onboarding_step_completed` and `onboarding_completed` through `@/features/analytics`. Each step is sent once, using the draft's `completedSteps` and `skippedSteps`.
  - The meet and intro steps are A4's `MeetCompanionStep` and `IntroFlightStep`. The name step calls `setCompanionNameCache`.
- **Home** (`app/(tabs)/index.tsx`):
  - A4's `CompanionScene`, sized by `lib/home/sceneHeight.ts`.
  - The Next Step card: `features/home/NextStepCard.tsx`, choosing by the pure `lib/home/nextStep.ts` (the playbook's Home priority; Scripture comes before the dove).
  - The goal rings: `features/home/GoalRings.tsx`, choosing by the pure `lib/home/goals.ts`.
  - The streak pill and the rings read `useServerHome()` (the full server `HomeState`).
- **Server** (migration 023, settlement 1.7.0):
  - `HomeState.today {localDate, wake, memorize, confess}`.
  - `private.settlement_qualifies(rewarded, reason)` mirrors settle's `qualifies`: rewarded, or `daily_cap_reached`, `already_rewarded_occurrence` or `not_scheduled_review`. **If `private.settle` ever changes its eligibility reasons, update this helper and `023_home_state_today.test.sql`.**

## Open items (not A5's, or later)
- **G3 device checks:** `docs/dev/IPHONE_CHECKLIST_G3.md` row 14 (signed-in rings). Also the full onboarding finish on a device: alarm creation, and the AlarmKit and Android permission prompts. That was never run on web, because it would create an anonymous Supabase user.
- **Owned by A7:** `sign_up_completed` and `permission_result`.
- **Cleanup:** legacy `components/onboarding/*` is still in the repo (`PaywallBottom` imports from it). Remove the dead parts when the paywall goes.
- **Branches:** `claude/g2-dev-links` (2455b55) gets no PR, per A0, who will delete it.

## Preview tips
- Use `mobile-web-gates` (onboarding) or `mobile-web-shell` (Home) on a fresh origin. Check that localStorage has no `@bible_wake_alarms` entries, and stub `HTMLMediaElement.prototype.play`. **Never open the ringing screen.**
- Don't press the onboarding finish on web.
- A cold Metro bundle takes about 70–80 s. Wait on the exact `entry.bundle` URL with curl.
- expo-font's fontfaceobserver can show a dev-only "12000ms timeout exceeded" overlay.
- After merging main, run `pnpm install` (new dependencies) and delete `.expo/types` before typecheck.
