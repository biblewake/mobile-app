# Bible Wake handoff

## A0 is now Claude (the founder's desktop profile), since 2026-12-23

**Stage: V3 redesign. Wave 1 is built; phone testing and Wave 2 (Flock) come next.** Codex and the other Claude profile are paused.

- **Base:** #124 (`eee9eec`) landed the combined version behind iPhone build 8, plus a fix for a held Stop being ignored on a cold start. It includes #91, #113 to #118 and #120 to #123, which are closed. Their branches are kept.
- **Read before building:** `docs/private/REDESIGN_V3_PLAN.md` (plan, conflicts, waves), `docs/private/playbooks-2026-12-23/`, and `docs/private/figma-v3/` (full-size captures of the current Figma pages). `docs/private/figma-export/` and `docs/design/redesign/` describe the previous design.
- **Database (NEW project):** migrations 001 to 029 applied; next free number 030. The project now has 3 auth users from device testing, so "0 users" checks no longer apply: confirm the count is unchanged instead.
- **Wave 0 is done: #125.** Five tabs with Flock, Me from the Home avatar (navigation 3.0.0), woodland scenes (`WoodlandHero`, `CurvedPanel`), the art registry (`lib/art/artRegistry.ts`), one `Celebration` component (preview: Settings, Developer, Celebrations), the Ark story removed. Results screens still use the old layout until Wave 3.
- **Wave 1 is built.** Everything in #126 to #160 is merged, except #148 (content): Home, weekly goal and daily routine, Memorize (tree, lessons, reviews, results, My Scriptures), Confess (session, celebration, saved, themes, focus), Alarms (home, editor, recital, reliability, missed alarm, deletes, sign-in), and all of onboarding V2.
- **#160 (D-046), from the founder's phone test:** a Scripture alarm opens on its verse, one microphone stops it and starts the recital, Declare words fade in, sound previews play on silent. Not yet retested on the iPhone. **Known gap, not fixed:** on iPhone, a recital opened after Apple's own Stop has no occurrence id, so it isn't settled (`ringParamsForRecital`, `app/_layout.tsx`). Found by reading the code; confirm on a device.
- **No session is working.** Waiting practice now has an owner (settlement 1.10.0). Nothing from Waves 0 and 1 has run on a phone yet. Account setup and phone checks: `docs/dev/ACCOUNT_SIGN_IN_SETUP.md`. Email sign-in still needs the founder's setup.
- **Content:** the passage list is approved (D-044, recorded in #148). **#148 stays open until the founder has reviewed the wording** in `docs/content/review/`. Then: apply their changes, set the units to `reviewed`, merge, apply migration 030 with `apply_migration`, and compare the stored text with the file by hash, because the SQL passes through an agent.
- **Phone test:** `docs/qa/V3_ALARM_DEVICE_CHECKS.md`, 16 steps, not run yet.
- **Founder setup in Supabase (new project):** Manual Linking is on (founder, 2026-12-24; not tested yet). Custom SMTP and 6-digit code templates, needed only for email sign-in.
- **Founder decisions waiting:** snooze lengths; "Follow my pathway" (`docs/handoff/agent-notes/v3-alarms-pathway-and-snooze.md`).
- **Worktree:** `C:\dev\bw-v3\base` follows main, for the founder's phone tests.
- **Not verified on a device:** real alarms, speech, haptics and Google sign-in on build 8. The #124 Stop fix is JavaScript only.

## Coordinator transfer, 2026-12-23

Codex has paused as A0. The founder selects the next coordinator. The [current coordinator handoff](docs/handoff/COORDINATOR_HANDOFF.md) covers the combined QA branch, the installed iPhone build, the draft PRs, and what remains in Phase 6. The earlier notes below are historical. In particular, #91 is included in iPhone build 8 and remains an open PR.

## Historical takeover: Codex, since 2026-12-13 01:56 CST

The founder confirmed all Claude agents are paused. Keep their worktrees intact.
The Phase 2 checkpoint below supersedes the paused work in section 3. #91 remains held for the next native build.

## Guest voice practice, 2026-12-14

- #119 (e1c52b1) merged after independent review and all four checks. #114 now at f51963b supports the new session fallback. The combined device checkout at a0da4f6 includes all six UI drafts and #119. All 1,027 tests and typecheck passed. The iOS bundle was served over the development tunnel. Verify actual speech on device.
- New project only. Anonymous sign-in is enabled and the founder added the Deepgram secret. Guest authentication and no-audio validation worked. The temporary guest was removed and the count returned to zero before device testing. Expect legitimate guest accounts after testing starts. No schema or native changes.
- Supabase now reports 29 anonymous access policy warnings. Reviewed owner checks for personal public-table rows. Revisit guest abuse controls before launch. See [guest recital handoff](docs/handoff/agent-notes/a0-guest-recital.md).

## Codex checkpoint, 2026-12-13

- Journey #106 (54820b7) includes #105, which was closed. The CTA goes to Memorize. The offline fallback checks account ownership. See `docs/handoff/agent-notes/a0-journey.md`.
- Alarms Home #108 (c2f7630) passed independent review after the configuration retry fix. Test iOS guest retries and confirmed snoozes on device. See `a3-alarms-home.md`.
- Home #107 (41c8b51) adds the weekly tracker, goals, Journey and alarm shortcuts. The muted gallery uses sample data. Check the native layout and account changes on device. See `a5-home-v2.md`.
- Memorize Home, full path and passage previews #109 (3b68fd1) merged after the signed-out header fix. See `a2-memorize-home.md`. All four checks passed on each of #106–109.
- Lesson steps #111 (30b7cdf), Confess #110 (1f6eb5d), and the alarm editor #112 (eaac505) merged after all four CI checks. A5 and A0 reviewed the alarm path. The editor stores a fixed seeded passage and displays the shared snooze duration. Changing checks applies the editor's fixed order. Hardware checks remain, particularly sound interruption, keyboard and wheel gestures, and scheduling.
- Remaining Phase 2 UI is in drafts. Keep them separate and collect muted visual evidence before merge. The local browser preview was denied. No web ringing or test alarm previews. Device work is listed in [the Phase 2 checklist](docs/qa/PHASE_2_DEVICE_CHECKS.md).
- A0 review order for Memorize is #113 My Scriptures (24de979), #114 Voice recital (4af97de), #115 Session Results (24e9fa6), then #117 Review (44ea7e9). All four checks passed on each. Review uses the library=1 shortcut from #113. Results can show expected WEB word marks from #114 without retaining a transcript. The shared ReviewFlow edits combine cleanly. Preserve adjacent tracker rows when merging main into each branch.
- Alarm Help #116 (e05e4ce) passed all four checks. Land the ringing changes first so only uninterrupted native tests from Help return to the sound question. A5 reviewed both sides of that interaction. No real alarm, permission prompts or device hardware exercised.
- A3 #118 (7959ec8) passed all four checks after A0 and independent review. Confirmed stops avoid a redundant request. Stale callbacks cannot dismiss a new ring. Interruptions unmount the recorder and bind one-time consumption to the live alarm. Read `docs/handoff/agent-notes/a3-alarm-flow.md`.
- Combined all six draft revisions locally on bebc926 for QA. Only TRACKER.md needed manual resolution. Final typecheck and all 1,019 tests passed at three workers. Lint had 119 warnings and zero errors before the last dismissal guard, and final CI passed. The static scan found all 338 literal translation calls in changed screens. No combined feature branch was published. Individual revisions and notes are pushed.
- No native or database changes. A0 checked the new project's migration history through 027, security advisor (no findings) and auth user count (zero) on 2026-12-13.
- Start subsequent PRs from current main. Keep the old Claude branches as reference only. Leave onboarding until Phase 3 and companion extras until Phase 4.

## 1. Read first
1. **`docs/product/DECISIONS.md`.** Newest first. The latest are **D-028 to D-034**: the redesign. Older rules still matter: D-008 (WEB only), D-010 (NEW project only), D-011 (all free), D-024 and D-027 (wake-up checks).
2. **`docs/design/redesign/PLAN.md`**: the redesign plan, the rules that override any design, and the phases.
3. **`docs/design/redesign/TRACKER.md`**: one row per screen, with owner and status.
4. **`docs/design/redesign/audit/01`–`05`**: a page-by-page audit of the founder's Figma file.
5. **`docs/product/EXECUTION_PLAN.md`**: stages, roles and the 8 rules.

## 2. Where we are
- **Done:**
  - **G0–G2** are complete.
  - **G3 (integration)** is complete for the P0 work: QA-01, QA-03 and QA-05 are merged, and the founder said the iPhone checklist all works.
  - Also merged: QA-02, 04, 06, 07, 08, 09, 11 and 12, plus the follow-ups (#85–#98).
- **Now: G3.5, the app redesign** (D-028), because the founder found the UI poor. Figma is the visual source of truth.
  - **Phase 1 (foundations) is complete:**
    - **#99:** tokens 2.0, the blue palette (D-030), Inter, and Baloo 2 for display
    - **#100:** the 48 Figma assets, plus static `<Companion>` and `<Scene>`
    - **#101:** Journey by Scripture days, migrations 026 and 027 (D-031, D-033)
    - **#102:** component kit v2, including BottomSheet, AnswerFeedbackSheet, CelebrationLayout and loading, offline and error states
    - **#103:** escapes in `lib/contracts/companion.ts`
    - **#104:** five tabs, navigation 2.0.0 (D-029), tokens 2.0.1 (Scripture in Inter Bold)
  - **Phase 2 (core screens) is in progress.** See the Codex checkpoint above.
- **Database (NEW project `jxyevrzlzyekmbqyiloq`):**
  - migrations 001–027 are applied
  - the security advisor is clean
  - 0 auth users
  - the next free number is **028**
- **Edge Functions:** `transcribe`, `verify-devotional-photo` and `analytics-outbox-sender`. The AI `verses` function was deleted (QA-05).
- **Phone:**
  - The founder's iPhone has dev build `701f894b`.
  - JS reaches it through Metro. The campus Wi-Fi blocks LAN, so use the tunnel: `npx --yes pnpm@10 start -- --tunnel` in `artifacts\mobile`.
- **Held for the next iPhone build (native):**
  - **#91** (QA-10, the old associated domain)
  - removing the unused `expo-video` package and plugin

## 3. Historical Claude checkpoints from 2026-12-12

All the work below was saved and pushed by A0 at the pause. **Review a WIP commit before continuing it.**

| Agent (founder's sidebar) | Worktree | Branch | State | Next |
|---|---|---|---|---|
| A4 Companion ("G2-06 Companion view and flights (A4), resumed") | `g2-rive-dove-f4c540` | `claude/g35-journey`, **PR #105** | Journey screen done. Main (five tabs) was merged in, and A0 committed that merge as WIP (6f83ed6) before it was re-checked | Check the "Continue in the Word" CTA targets `/memorize`. Run typecheck, test and lint, get CI green, merge. Then Dove Profile, Daily Goals and the Milestone Celebration (TRACKER rows) |
| A5 Frontend ("G2-07 … (A5), resumed") | `g2-app-shell-be4713` | `claude/g35-home-v2` (WIP 48abb45) | Home V2 started: `lib/home/homeV2.ts` plus tests, `HomeV2Parts.tsx` and `useServerHome` changes | Finish Home V2 (Figma 08, `29:2`; the brief is in TRACKER), then Phase 3 onboarding |
| A2 Learning ("G2-05 Learning engine … (A2)") | `adoring-perlman-197860` | `claude/g35-memorize-home` (WIP f66facd) | Memorize Home V2 started: `features/memorize/*`, `lib/learn/memorizePath.ts` plus tests | Plan in its note `a2-phase2-memorize-confess-plan.md`, 7 PRs: (1) Memorize Home and Path, (2) lesson steps, (3) voice recital, (4) Review, (5) Results, (6) the Confess tab, (7) My Scriptures and Details. 1 and 6 can run in parallel |
| A3 Native alarm ("G2-02 Native alarm module (A3), resumed") | `g2-native-alarm-135d73` | `claude/g35-alarms-home` (WIP 94b917b) | Alarms Home V2 started: `features/alarms/*`, `lib/alarm/alarmsHome.ts` plus tests and a dev screen. **Cut before #104**, so merge main | Alarms Home V2, then the editor sub-screens (Figma 37, 39–44, 49), then the ringing flow (45–48) with the **mandatory safety deviations** in PLAN.md |
| A7 Access | `g2-analytics-8d85c9` | none | BW-G2-09 done (#70, #72, #74, #76, #77) | Idle |

The agents' hand-over notes are in the repo at `docs/handoff/agent-notes/`, copied there on 2026-12-13. **All agent rules, including for Codex, are in `AGENTS.md`.**

**Phases after Phase 2** (PLAN.md):
- 3: onboarding. The 29-step Figma flow. Guest-to-account linking is needed (sign-in currently can't keep guest progress). The test alarm awards nothing.
- 4: companion and progression screens.
- 5: Me and Settings (R1 parts).
- 6: QA. Compare screenshots with Figma, rerun the iPhone checklist.

## 4. Figma
- **File:** `XWm4FNdJxwVt4VG5vo8oeV` (*Beyond the Horizon | Asset Library*). The Figma MCP is **rate-limited** (Education plan).
- **The full export is on disk:** 531 frames as 2x PNG, plus each page's "Implementation" notes frame, in `docs/private/figma-export/` (**private, never commit**), with `index.json`. Re-export with `node tools/figma-export.mjs XWm4FNdJxwVt4VG5vo8oeV` (needs `$env:FIGMA_TOKEN`; the founder makes it).
- Agents work from the PNGs, and use Figma only for exact values (`get_design_context`, after loading the figma-design-to-code guidance).

## 5. Rules that override any design (PLAN.md)
- **Alarm safety:**
  - the big hold-to-stop, never a link
  - silence before the recital
  - the D-027 fallback: math, then Stop after 3 failures or 2 minutes
  - no back arrows on the ringing, challenge or recital screens
  - "Stop only" while alarms load
  - test alarms award nothing
  - the iOS AlarmKit screen comes first
- **Scripture is WEB only** (D-008). Figma's KJV samples and translation pickers are placeholders.
- **Confessions:** no recording. Modes are Aloud, Silently and Read it, labelled as paraphrase.
- **Progress comes only from the server**, counted once. No fake numbers.
- **The dove** is the user's own name ("Olive" in Figma is sample text).
- **Release scope (D-028, D-034):** P1 and P2 screens are hidden (Flock, Shop, Premium, Insights, stats, etc.). Explore, Add Scripture and Explore Confessions are hidden until there's more content.

## 6. How A0 works here
- **Merging:**
  - Review every PR, and merge with `gh pr merge <n> --squash`, **never `--delete-branch`**.
  - One PR per branch, fresh from main; no stacking.
  - Use a reviewer subagent for alarm-path PRs.
- **Database:**
  - `apply_migration` only, on the NEW project, never `cmaysraaclfvofiynctl`
  - SQL tests inside begin/rollback
  - after each change, `get_advisors` and confirm 0 users
- **Files:**
  - Write and Edit tools only.
  - For `\uXXXX`, use Python `chr(92)`.
- **Previews:**
  - Never render the ringing screen in a browser preview.
  - Muted previews only.
- **Running agents:**
  - At most 4 sessions, at **medium** effort (the founder asked for Opus 5.5 medium).
  - Sessions hit the 5-hour limit often; resume them with a short message.
  - **Only one coordinator at a time.** Before resuming, check `git log origin/main`, `gh pr list` and each worktree's `git status`.
- **Founder style:** short, plain updates; one decision at a time, with a recommendation; record each as a D-row.

## 7. Open founder items
- Story, keepsake and milestone text (placeholder keys).
- Unit 1 content review.
- Art gaps:
  - grey smudges in `dove-left-facing-wings-open`
  - no adult dove stage
  - the "olive tree" is a branch
  - approximate accessory placement
- Analytics stays off (D-026).
- Before release:
  - the `content_preview` and `story_preview` flags off
  - Unit 1 and the Ark stories published
  - App Store sign-off
- Email sign-up and account linking: ask the founder before Phase 3.
