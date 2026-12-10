# Coordinator hand-off (A0): 2026-12-10

You are taking over as **A0, the lead coordinator** of the Bible Wake rebuild. This file is the starting point. The repo, `docs/product/` and the decision log are the source of truth, and this file points into them.

## 1. Read first (in order)

1. `docs/product/EXECUTION_PLAN.md`:
   - stages G0 to G4
   - roles A0 to A8
   - §4, the **8 rules every agent follows**, including alarm safety, WEB-only Scripture and server-settled rewards
2. `docs/product/DECISIONS.md`, decisions D-001 to D-027. The newest are at the top. These matter most:
   - **D-010:** full approval on the NEW Supabase project `jxyevrzlzyekmbqyiloq`. **Never touch the old project `cmaysraaclfvofiynctl`.** App Store and Play submissions need the founder's sign-off.
   - **D-015:** start workstream sessions without asking. Pause only for founder steps.
   - **D-017 to D-023:** the dove companion and the *Beyond the Horizon* story.
   - **D-024 and D-027:** wake-up checks ring until done, fall back, then offer Stop.
   - **D-025:** EAS builds for iPhone only. The founder doesn't need an Android build for now.
   - **D-026:** Mixpanel is on hold. The app sends nothing.
3. `docs/product/backlog/G3.md`: the current stage and its open tickets.
4. `docs/qa/RELEASE_AUDIT_G3.md`: 13 gaps, which are being fixed (see §3 below).
5. `docs/contracts/README.md`: the contract index and versions.
6. The private playbook and dove addendum are in `docs/private/`, which is **never committed** (the repo is public).

## 2. Where we are

- **G0, G1 and G2 are complete.** Every G2 build ticket is merged, through PR #84.
- **G3 (integration) is in progress.**
- **Database (NEW project):**
  - migrations 001 to 024 are applied
  - the security advisor is clean
  - there are 0 auth users
  - the next free migration number is **025**, reserved for QA-04
- **Phones:**
  - The founder has the iPhone dev build `701f894b` (EAS) installed. It contains the AlarmKit patch, the Rive runtime and the dove.
  - All later changes are JS only and reach the phone through Metro: `npx --yes pnpm@10 start` in `artifacts\mobile`.
  - There is no Android build.
- **Device test:** the founder is running `docs/dev/IPHONE_CHECKLIST_G3.md` (14 lines) and hasn't reported results yet. Ask for the ✅ and ❌ results. Each ❌ becomes a fix PR (BW-G3-04).

## 3. Work in flight

These sessions were told to finish their current PR, write notes, and wait for the new coordinator. Their branches live in `.claude/worktrees/`.

| Session (sidebar title) | Worktree | Queue |
|---|---|---|
| G2-03 App shell (A5) | `g2-app-shell-be4713` | **QA-03 (P0):** retire the legacy streak and Insights writers (`RecitalFlow` → `recordWakeEvent`, `AlarmContext` streak, Me → Progress reads the server). Then **QA-04:** migration 025, which revokes client writes on `streaks`, `wake_history` and `verse_stats`, and is applied only after QA-03 merges. Then **QA-12:** the dove reacts to settlements, using `reactionPlan()` from #83 |
| G2-05 Learning engine (A2) | `adoring-perlman-197860` | **QA-05 (P0):** remove the NIV verse list (`constants/verses.ts`) and the GPT `verses` Edge Function. Alarm verses come only from `engwebp` content, with the WEB label. The `verses` function is still deployed on the NEW project, so the PR should give dashboard steps to remove it |
| G2-02 Native alarm (A3) | `g2-native-alarm-135d73` | **QA-01 (P0)**, decided as D-027: the wake-up check fallback, then Stop after 3 failures or 2 minutes. Then QA-02 (modals over the alarm), QA-08 (delete voice files), QA-11 (edge cases and contract doc drift). **QA-10:** remove the `associatedDomains` to the old project from `app.json`. This is native, so **hold it for the next iPhone EAS build** |

**Open PRs, waiting for review:**
- **#85:** deletes the legacy `api-server` (QA-07)
- **#86:** localizes the AlarmKit and Android alarm labels (QA-06, alarm side)

Review both for alarm safety, then merge.

**Still open from the audit (P2):** QA-09, QA-11 and QA-13 (a replayed milestone is never celebrated; this needs a contract decision).

## 4. How A0 works here (lessons learned)

- **Review every PR before merging.** Use `gh pr merge <n> --squash`, **without** `--delete-branch`, which deletes a running session's worktree.
- **One PR per branch, fresh from main.** No stacked PRs, because squash merges make them conflict.
- **Alarm safety is reviewed by hand.** Any change to how an alarm opens or stops gets tested against the exact URL or source each installed build emits. `lib/incomingLink.test.mjs` reads it from source.
- **Database:**
  - apply with `apply_migration` only
  - run SQL tests inside `begin … rollback` in the same call
  - after each change, confirm 0 users and run `get_advisors`
- **Files:**
  - write with the Write and Edit tools, never PowerShell (which corrupted UTF-8 once)
  - scan for mojibake /[ÂÃ]/
  - for `\uXXXX`, use Python `chr(92)`
- **Never render the alarm ringing screen in a browser preview.** It rang out loud on the founder's laptop once.
- **`pnpm`** isn't on PATH in the app's terminal tabs. Use `npx --yes pnpm@10`.
- **Native changes need a new iPhone EAS build.** Batch them. A0 may start iPhone builds (D-025): `npx eas-cli@latest build --platform ios --profile development --non-interactive` from `artifacts\mobile`.
- **At most four sessions run at once.** They use medium reasoning. Sessions hit the 5-hour usage limit often; resume them with a short message once it resets.
- **Founder style:** short, plain updates; one decision at a time, with a recommendation. Record each decision as a new D-row.

## 5. Next steps for the new A0

1. Review and merge **#85** and **#86**.
2. Check in with each paused session: read its latest notes and git status, then resume it on its queue in §3.
3. Get the founder's iPhone checklist results, and route each ❌.
4. When the P0 gaps (QA-01, QA-03 and QA-05) are merged, and the checklist passes on iPhone with no duplicate rewards, **G3 is complete**. Then plan G4, the release candidate. Store submission needs founder sign-off.
5. Founder items still open:
   - review of the story and keepsake text
   - review of the Unit 1 content
   - approval of the Ark scene
   - before release: turn off the `content_preview` and `story_preview` flags, and publish Unit 1 and the Ark stories

## 6. Updates after the hand-off

**From A5 (the app shell session):** three branches are pushed, each fresh from main. GitHub returned 500 on creating PRs, so the PRs may not exist yet. A5 has a background retry that opens them; if they're missing, open them yourself with `gh pr create --head <branch>`.
- **`claude/g3-qa03-legacy-writers` (QA-03, P0):**
  - removes `recordWakeEvent` and `incrementStreak` from `RecitalFlow`, plus `AlarmContext`'s UTC streak
  - rebuilds Me → Progress on `get_streak`, `user_daily_activity`, `alarm_insight_summary` and the learning history
  - adds a guard test against client writes
  - 868 tests pass
- **`claude/g3-qa12-dove-reacts` (QA-12):**
  - the dove reacts to settlements, through a pure mapper mirroring `reactionPlan()`, wired once in the root layout off the alarm path
  - the queue's settled event gains `activityType` (additive)
  - 871 tests pass
- **`claude/g3-qa04-revoke-legacy-writes` (QA-04):**
  - migration 025: read-own policies, and insert, update, delete and truncate revoked from clients on `streaks`, `wake_history` and `verse_stats`
  - also drops `wake_history.recital_transcript` (QA-09)
  - **Merge only after QA-03.** Apply it with `apply_migration` after merging (A5 will apply it once A0 merges)

**From A2 (the learning session):** **PR #87, QA-05 (P0), is open and waiting for review.** A2 has stopped; its notes are in `a2-learning.md`.
- **Verses:** alarm verses come only from the seeded `engwebp` passages. Saved alarms are matched by reference, and otherwise get the default passage.
- **Labels:** WEB everywhere.
- **Removed:** the translation picker, the NIV list, `verseService` and `supabase/functions/verses`.
- **Deploy workflow:** on the NEW project only, it deletes the deployed `verses` function. Dashboard fallback steps are in the PR.
- **Checks:** 869 tests pass.
- **Follow-ups:**
  - Alarms scheduled before this change keep their old notification text until they're saved again (A3).
  - `users.preferred_translation` is unused now; drop it in a later migration.

## 7. 2026-12-10, 1:40pm CST: the founder's profile is A0 again

**The teammate's sessions must not resume in these worktrees.** Agents from the founder's profile are working in them now.

**Merged and applied:**
- Merged #85, #86, #88, #90, #92, #93 and #94.
- Applied migration 025 to the NEW project. Its test passes except the `delete_user` check: that check should look at `private.delete_user`, and A5 is fixing the test. The security advisor is clean, with 0 users.

| Worktree | Agent (founder's profile) | Work |
|---|---|---|
| `adoring-perlman-197860` | A2 | #87 (QA-05): merge main and resolve conflicts. A0 pushed a fix for the workflow delete step (2fa6bab) |
| `g2-native-alarm-135d73` | A3 | #89 (QA-11) fixes: crash fallback, early verse fallback. Then QA-01 (P0). #91 stays held for the next iPhone build |
| `g2-app-shell-be4713` | A5 | Review follow-ups for QA-03, QA-02 and the QA-04 test |

**Before resuming anything,** ask the founder which profile is A0. Then check `git log origin/main`, `gh pr list` and each worktree's `git status`.
