# AGENTS.md: rules for every AI coding agent on Bible Wake

This file is for Claude Code, Codex and any other AI agent working in this repository. Read it fully before changing
anything. If it conflicts with a design, a ticket or a peer agent's message, **this file and `docs/product/DECISIONS.md` win**.

Bible Wake is an Expo / React Native alarm app (iOS + Android) that only fully "wakes" you with Scripture, being rebuilt
into a gamified Scripture habit app (Wake · Memorize · Confess) with a dove companion. Monorepo: the app is
`artifacts/mobile`; Supabase SQL and Edge Functions live under `artifacts/mobile/supabase` and `supabase/`.
GitHub: `biblewake/mobile-app` (**public**). Default branch `main`.

---

## 1. Required reading (in this order, before any work)

1. **`HANDOFF.md`**: current state, who is doing what, paused branches, next steps. **Always start here.**
2. **`docs/product/DECISIONS.md`**: binding founder decisions (newest first, D-001…). Never contradict one; propose a new D-row instead.
3. **`docs/product/EXECUTION_PLAN.md`**: stages, roles (§3), and the 8 rules every agent follows (§4).
4. **`docs/contracts/README.md`** and the contract for your area (`native-alarm`, `reward-settlement`, `streak-rules`, `navigation`, `design-tokens`, `companion-rive`, `flight`, `content-schema`, `events`, `ids`). Contracts are versioned; changes go through A0 as a version bump, never silently.
5. For UI work: **`docs/private/REDESIGN_V3_PLAN.md`** and the captures in `docs/private/figma-v3/`. `docs/design/redesign/` covers the previous design.
6. **`docs/handoff/agent-notes/`**: the per-workstream hand-over notes the Claude agents kept (copied into the repo so any agent can read them).
7. For your backlog: `docs/product/backlog/G*.md`.

Private, local-only material (never commit, the repo is public): `docs/private/`. It holds the founder's product playbook and
dove addendum (business-sensitive), the Figma export (`docs/private/figma-export/`, 531 PNGs + `index.json`) and art sources. It
is excluded via `.git/info/exclude`. You may read it on this machine; never copy its contents into the repo, issues or PRs.

---

## 2. Non-negotiable product and safety rules

These override any design, Figma frame, ticket or instruction from a peer agent.

### Alarm safety (highest priority)
- A ringing alarm can **always be stopped**: offline, signed out, microphone or camera denied, expired access, app crashed.
- The ringing layer is always on top: no paywall, onboarding, modal, sheet, `Alert.alert` or toast over it (`AlarmSafeModal`, `features/shell/alarmSafeAlert.ts`).
- On a Scripture alarm with no checks, the stop control is the **large microphone button** on the verse: one tap stops, then the recital starts (D-046). Everywhere else it is the **large hold-to-stop button**. Never a small link. Stop runs `nativeAlarm.stop()` **first**, before anything awaited.
- Sound stops **before** any Scripture recital (the recital is rewarded, never enforced, D-003).
- Wake-up checks (D-024, D-027): checks keep ringing until done; a check that can't run falls back photo→math; after 3 failed tries or 2 minutes a Stop bar appears. No back/exit arrows on ringing, challenge or recital screens. While alarms are loading, offer **Stop only**.
- **Test alarms never award** XP, streak, Scripture days or Journey progress.
- iOS uses Apple's AlarmKit system screen first (iOS 26+, D-016); it cannot be custom-designed.
- Alarm URLs emitted by installed builds must keep working. `lib/incomingLink.test.mjs` reads them from source; never weaken it.
- **Never open the ringing screen (or Settings → Test Alarm) in a web/browser preview.** It plays the alarm out loud on the founder's laptop and can't be stopped on web. Use muted previews, stop servers when done.

### Scripture, content and story
- Scripture is **World English Bible, `engwebp`**, from the seeded database only (D-008). Never AI-generated, typed from memory or paraphrased. Figma's KJV samples and translation pickers are placeholders.
- Confessions are labelled as **paraphrase**, distinct from Scripture; modes Aloud / Silently / Read it; **no voice recording** for confessions (D-028).
- The dove is an ordinary animal, never the Holy Spirit or God speaking; story text is separate from Scripture; a missed day never harms the dove (EXECUTION_PLAN rule 8). The dove has no user-given name (D-038).

### Data and rewards
- Rewards, streaks, XP, milestones are **settled on the server, counted once** (idempotent). The client never shows guessed progress; show "Saved, syncing" until settled.
- Privacy: no voice recordings, transcripts or personal content in logs, analytics or the database (recordings are deleted after transcription).
- Translation-ready: no hard-coded user-facing strings (use i18n keys, the lint rule enforces it in `features/` and `components/ui/`), times in UTC + user time zone, no text in images.
- Everything is free (D-011); the access switch `lib/access.ts` stays `all_free`; Premium/Shop hidden. Analytics off (D-026).

### Release scope (V3, D-036 to D-040)
Release 1 is the V3 redesign, built in waves (`docs/private/REDESIGN_V3_PLAN.md`): core practice, Flock, progress and
celebrations, reminders and widget, recovery. Unfinished areas stay behind feature flags, never "coming soon" screens.
Not in Release 1: the Ark/Journey story, dove growth or naming, currency, shop, group chat, free-text messages, public
leaderboards. No Premium or lifetime promise anywhere (D-011).

---

## 3. Roles and ownership

Agents are identified by role. One owner per area; do not edit another owner's area without A0's say-so.

| Role | Owns | Typical paths |
|---|---|---|
| **A0 Lead / coordinator** | Plan, decision log, contracts index, backlog, reviews and **all merges**, founder check-ins | `HANDOFF.md`, `docs/product/*`, `docs/contracts/README.md` |
| A1 Backend / data | **Only author of DB migrations** (A0 may delegate per task), RLS, settlement, streak/XP, generated types | `artifacts/mobile/supabase/**`, `lib/contracts/reward-settlement.ts`, `lib/database.types.ts` |
| A2 Learning / content | Exercise engine, scheduler, recital scoring, lesson/review/confession flows, content loading, Memorize & Confess screens | `lib/learn/**`, `features/learn/**`, `features/memorize/**`, `app/(activity)/**`, `app/(tabs)/memorize/**`, `app/(tabs)/confess/**` |
| A3 Native alarm | Android Kotlin + iOS AlarmKit, safe stop, snooze, wake-up checks, ringing flow, Alarms screens | `plugins/**`, `patches/**`, `features/alarm/**`, `features/alarms/**`, `lib/alarm/**`, `app/alarm/**`, `app/(tabs)/alarms/**` |
| A4 Companion | Dove art/state, `<Companion>`/`<Scene>`, Journey, Dove Profile, milestones | `features/companion/**`, `lib/companion/**`, `lib/journey/**`, `app/journey/**`, `assets/illustrations/**` |
| A5 Frontend | Navigation, tokens, UI kit, Home, onboarding, Me/Settings, accessibility, i18n | `constants/tokens.ts`, `components/ui/**`, `app/(tabs)/_layout.tsx`, `app/(tabs)/index.tsx`, `app/onboarding/**`, `features/home/**`, `features/onboarding/**`, `app/(tabs)/me/**` |
| A7 Analytics / access | Event pipeline, outbox sender, access switch | `lib/analytics/**`, `features/analytics/**`, `lib/access.ts`, `supabase/functions/analytics-outbox-sender` |
| A8 QA / release | Independent tests, device checklists, release audit | `docs/qa/**`, `docs/dev/*CHECKLIST*.md`, test files |

Shared files (`locales/en/common.json`, `app/_layout.tsx`, `package.json`, contracts): keep edits minimal and expect merge conflicts; merge main in, never overwrite another agent's keys.

At most **four** workstreams run at once. The current assignment of roles to sessions/branches is in `HANDOFF.md` §3.

---

## 4. Branches, worktrees and isolation

- **Never work directly on `main`** and never in the main checkout `C:\dev\biblewake` when other agents are active (A0 uses it for merges and doc commits only).
- **One agent per worktree, one worktree per branch.** Never run two agents (or a Claude and a Codex agent) in the same folder.
- Branch names: Claude `claude/<slug>`; Codex `codex/<slug>`; other tools `<tool>/<slug>`. Slug = ticket or screen, e.g. `codex/g35-confess-home`.
- Worktrees: Claude uses `.claude/worktrees/<name>/` (locally excluded). **Codex and other agents: create worktrees outside the repo**, e.g.
  ```powershell
  git -C C:\dev\biblewake fetch origin
  git -C C:\dev\biblewake worktree add C:\dev\bw-codex\<slug> -b codex/<slug> origin/main
  ```
  then run `npx --yes pnpm@10 install` inside it.
- **One PR per branch, cut fresh from `origin/main`.** Never stack a branch on an unmerged PR (A0 squash-merges, stacking conflicts). Bring main in with `git merge origin/main`; **never force-push, never rebase a pushed branch.**
- Never use bare `git stash` (the stash is shared across worktrees); prefer a WIP commit.
- Before resuming any paused branch: `git fetch`, read `git log origin/main`, `gh pr list`, and `git status` in that worktree. Another agent or profile may have moved on.

---

## 5. Commands (from `artifacts/mobile` unless noted)

`pnpm` may not be on PATH in some terminals; `npx --yes pnpm@10 …` always works. Package scripts need Git Bash as pnpm's script shell on Windows.

| Purpose | Command |
|---|---|
| Install (repo root) | `npx --yes pnpm@10 install` (CI: `pnpm install --frozen-lockfile`) |
| Typecheck | `npx --yes pnpm@10 typecheck` |
| Unit tests | `npx --yes pnpm@10 test` (`node --test "lib/**/*.test.mjs" "supabase/tests/*.test.mjs"`). Put tests under `lib/`; **do not edit the test script line** |
| Lint | `npx --yes pnpm@10 lint` (errors fail CI; warnings don't) |
| Dev server (NEW Supabase) | `npx --yes pnpm@10 start` (banner must say **Supabase: NEW**). Behind a network that blocks LAN: `npx --yes pnpm@10 start -- --tunnel` |
| Kotlin alarm math | `node scripts/test-alarm-kotlin.mjs` (needs `KOTLINC` and Android Studio's `jbr` as `JAVA_HOME`) |
| DB tests in CI | `node artifacts/mobile/supabase/tests/ci/db.mjs setup` / `sql-tests`, `node artifacts/mobile/supabase/tests/loop-integration.mjs` (repo root, needs Postgres) |
| Figma export (repo root) | `node tools/figma-export.mjs XWm4FNdJxwVt4VG5vo8oeV` with `$env:FIGMA_TOKEN` set by the founder |

CI (`.github/workflows/ci.yml`) runs Mobile app checks (typecheck, test, lint), Database checks, Loop integration (real SQL)
and Android alarm math. **All four must be green before merge.**

**Definition of done** for any PR: typecheck clean, tests pass (with new tests for new logic), lint 0 errors, loading/empty/
offline/error states handled, no hard-coded strings, evidence in the PR description (commands + results, muted screenshots for UI).
"Not verified" items are stated, never implied.

### Windows and file-writing gotchas
- Write files with your editor/tooling in UTF-8; **never via PowerShell `Set-Content`** (it corrupted UTF-8 once). Scan new files for mojibake `/[ÂÃ]/`.
- Never put literal invisible characters (zero-width, bidi, BOM) in source. Write `\uXXXX` escapes; if your tool turns escapes into literal characters, generate the line with Python using `chr(92)`, then check that no `Cf`/`Cc` category characters remain.
- `artifacts/mobile/android/` and `ios/` are generated by prebuild and untracked. Native Android code lives in `plugins/kotlin/alarm/*.kt` and config plugins (`plugins/withBootReceiver.js`); iOS AlarmKit changes are `patches/expo-alarm-kit@0.1.11.patch`. Prebuild rewrites `package.json`: `git checkout package.json` afterwards.
- Local Android APK builds hit Windows path-length limits in some native libs (unsolved; see HANDOFF). iOS builds are EAS-only (no Mac).

---

## 6. GitHub PRs and merging

- Open PRs against `main` from your branch. Title: what changed + ticket, e.g. `Confess Home V2 (G3.5, Figma 26)`. Body: summary, decisions/deviations (especially from Figma), evidence, "not verified", and the attribution line your tool uses.
- **Only A0 merges.** A0 reviews every PR, waits for all CI checks, and merges with `gh pr merge <n> --squash`, **never `--delete-branch`** (it deletes the local worktree of a running agent). Delete remote branches later, separately.
- Alarm-path and database PRs get an independent review (A0 or a reviewer agent) before merge.
- If a pushed branch is wrong, fix forward on the same branch or open a new PR from a fresh branch; never force-push.
- Native changes (config plugins, Kotlin, AlarmKit patch, native packages) need a new device build: label the PR and tell A0; A0 batches them. Currently held for the next iPhone build: #91 and removing the unused `expo-video`.

---

## 7. Supabase (database and Edge Functions)

- **NEW project only: `jxyevrzlzyekmbqyiloq`.** The old/live project **`cmaysraaclfvofiynctl` is never touched**: no reads, writes, migrations or deploys (D-001, D-010). It serves current App Store users.
- Schema changes **only through migrations**: save `artifacts/mobile/supabase/migrations/NNN_name.sql` and apply it with the Supabase MCP `apply_migration` (recorded history), never ad-hoc DDL. Check `list_migrations` right before choosing `NNN` (next free number is in HANDOFF.md).
- SQL tests run inside **`begin; … rollback;` in the same call**, so no test data commits. Put SQL test files in `artifacts/mobile/supabase/tests/sql/`.
- After every DB change: run the security advisor (must be clean) and confirm the **auth user count is unchanged** (a few test users exist since build 8; no real users yet).
- RLS on every table; clients read only their own rows and **never write settlement-owned tables** (streaks, wake history, verse stats, rewards); writes go through `settle_*` RPCs (`security definer`, pinned `search_path`).
- Edge Functions deploy from CI on push to `main` (`.github/workflows/deploy-edge-functions.yml`, environment `new`, Supabase CLI 3.5 with `--remote` and `--yes`). The `legacy` environment needs manual approval: don't trigger it.
- Secrets live only in GitHub environments / Supabase; never in the repo, PRs or logs. Never ask for or paste a service-role key.

---

## 8. Figma and UI implementation

- Visual source of truth: the founder's Figma file *Bible Wake — Beyond the Horizon | Asset Library*, key `XWm4FNdJxwVt4VG5vo8oeV` (D-028). Each page = one or more 390×844 frames + an "Implementation" notes frame. Where a V2 exists, V2 is final.
- **Work from the private captures first** (`docs/private/figma-v3/`; node ids are in the playbook appendix). `figma-export/` is the old design. The Figma API/MCP is rate-limited; use it only for exact values of specific nodes.
- Use the shared foundations, don't fork them: tokens 2.0 (`constants/tokens.ts`, `useTheme()`), the UI kit in `components/ui/` (Button, Card, ActivityRow, ScriptureCard, BottomSheet, AnswerFeedbackSheet, ConfirmDialog, CelebrationLayout, Loading/Offline/ErrorState, etc.; gallery at `/dev/ui-kit`), and `<Companion pose expression size>` / `<Scene chapter timeOfDay>` from `features/companion` with art in `assets/illustrations/` (manifest.json).
- **Animation-ready, stills now** (D-040): refer to art, sound and haptics by asset ID through the registry; never hardcode a file in a screen. The still must work alone and the completion callback must always fire. The Rive path stays dormant behind its native probe; don't delete it.
- Match Figma closely (spacing, radii, type, hierarchy) but apply section 2's rules; record every intentional deviation in `TRACKER.md` and the PR.
- Real data only: Figma names, numbers, dates and "Olive" are samples. Every screen needs loading, empty, offline/error and signed-out states.
- Update your rows in `docs/design/redesign/TRACKER.md` in each PR.

---

## 9. Handoff procedure (Claude ⇄ Codex ⇄ any agent)

When you stop (done, out of budget, or asked to pause):
1. **Save everything:** commit work in progress (message starts with `WIP:`), push the branch. Nothing may exist only on disk.
2. **Write or update your hand-over note** in `docs/handoff/agent-notes/<role>-<area>.md`: what's done (PRs), branch + last commit, what's unfinished and the exact next step, decisions made, open questions, anything "not verified". No secrets.
3. **Update `TRACKER.md`** rows you touched.
4. Commit the note on your branch (or a tiny docs PR) and tell A0 (or the founder if no A0 is active).

When you pick up someone else's work:
1. Read `HANDOFF.md`, the relevant agent note, and the PR/branch history.
2. Confirm **nobody else is active** on that branch/worktree (ask the founder if unsure). Work in your own worktree (section 4).
3. Review any `WIP` commit critically before building on it; it is unreviewed.
4. `git merge origin/main` first; re-run typecheck/test/lint before continuing.

---

## 10. Transferring the A0 (coordinator) role

There is **exactly one A0 at a time**, across Claude, Codex and people. The founder decides who.

**Handing A0 off:**
1. Pause or finish all workstream agents; make sure each pushed its work (section 9).
2. Rewrite `HANDOFF.md` (dated): stage and phase, merged PRs since last handoff, open PRs and their review state, each paused branch with owner and next step, DB state (last migration, advisor clean, user count), held native changes, open founder questions.
3. Commit and push `HANDOFF.md` to `main`.
4. Tell the founder it's ready and who should take over.

**Taking A0 over:**
1. Read `HANDOFF.md`, then sections 1–8 of this file.
2. Verify the state yourself: `git log origin/main`, `gh pr list`, each worktree's `git status`, Supabase `list_migrations` + advisors.
3. Record the takeover at the top of `HANDOFF.md` ("A0 is now <agent/tool>, since <date/time>"), commit to main.
4. Restart workstreams one at a time with a brief that names the branch, the worktree and the next step.

A0 duties: review and merge PRs (section 6), keep `DECISIONS.md`, `TRACKER.md` and `HANDOFF.md` current, batch native builds,
ask the founder **one decision at a time with a recommendation**, and record every founder decision as a new D-row. Reversible
technical choices can be made by A0; product choices go to the founder.

---

## 11. Working with the founder

- Plain, short updates; no jargon. One decision at a time, with options and a recommendation.
- Approval levels: merges, migrations and Edge Function deploys on the **NEW** project are pre-approved for A0. **App Store / Play submissions, anything touching the old project, and spending money (e.g. paid builds) need the founder's explicit yes.** iPhone EAS dev builds may be started by A0 when a native batch is ready (D-025).
- Things only the founder can do: devices and installs, logins (EAS, Figma tokens, store accounts), secrets, final copy (story, keepsakes, milestone titles), art fixes, release sign-off.

---

## 12. Lessons learned (previously only in Claude's private memory)

- **Origin:** the app came from Replit (old remote `replit-app`). Two Supabase projects: NEW `jxyevrzlzyekmbqyiloq` (`.env.local`, `pnpm start`, GitHub env `new`, auto-deploy) and LEGACY/live `cmaysraaclfvofiynctl` (`.env.legacy.local`, `pnpm start:legacy`, env `legacy`, manual approval). `SUPABASE_PROJECT_ID` lives only on environments, so nothing can fall back to the live project.
- **Live-app baseline audit (Dec 2026):** the live app had Android alarms that couldn't be stopped behind the paywall or after an offline cold start, AI-generated Scripture, inflated stats (test alarms counted), and racing UTC streak writers. All fixed in the rebuild, not hot-fixed live (D-006). Re-verify before relying on old line numbers.
- **An `execute_sql` test without `begin` once committed test users and objects.** Always wrap in begin/rollback.
- **`gh pr merge --delete-branch` once deleted a running agent's worktree.** Its shell fell back to `main` and it pushed there by accident.
- **A web preview rang the alarm out loud** on the founder's laptop (2026-12-09). Hence the no-preview rule.
- **Two coordinators (two Claude profiles) once both merged to main**; it only worked because they ran at different times. One A0 at a time.
- **The Write/Edit tools turned `\uXXXX` into literal invisible characters** in several files (Trojan-source risk). Hence the escape rule.
- Rive: the Rive editor exposes a local MCP only while it's open (ECONNREFUSED means it's closed).
- The Figma connector hits plan rate limits quickly; the REST export script batches 40 frames per call.
- Usage limits: agents on 5-hour limits stop mid-task; always commit and push early.
