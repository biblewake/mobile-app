# App redesign: plan (G3.5, before G4)

**Source of truth for visuals:** the founder's Figma file *Bible Wake — Beyond the Horizon | Asset Library*
(`XWm4FNdJxwVt4VG5vo8oeV`). The founder's brief is in the 2026-12-11 conversation and summarized below.
**Page-by-page audit:** [`audit/`](audit/):
- `01` assets, Home and companion
- `02` Memorize
- `03` Confess and Alarms
- `04` Flock, Me and Settings
- `05` onboarding: steps 19–29 unread because of the Figma rate limit, second pass pending

## What the brief asks
- Rebuild the app to match Figma closely: tokens, reusable components, real data and every state.
- **Static art only. No animation in this phase.**
- Companion and illustration components take a pose, expression and size, so animated versions can replace the stills later.

## Rules that stay, whatever a design shows
These are adjusted in the build and listed under "Deviations" in the tracker:
1. **Alarm safety** (D-003, D-024, D-027):
   - The ringing screen is always on top, with the big hold-to-stop button. It is never shrunk to a text link.
   - Sound stops before any check or recital.
   - Checks fall back from photo to math, then show Stop after 3 failures or 2 minutes.
   - The challenge and recital screens have no back or exit arrows.
   - While alarms load, the screen offers Stop only.
   - Test alarms award nothing.
   - The iOS AlarmKit system screen comes first and can't be custom-designed.
2. **Scripture is WEB only** (D-008). The KJV sample text and the translation pickers become WEB-only.
3. **Confessions:** no voice recording. Modes are Aloud, Silently and Read it. Each confession is labelled as a paraphrase, distinct from Scripture.
4. **Progress comes only from the server** (settlement), counted once. Nothing is skipped, faked or shown before the server confirms it.
5. **The dove is the user's to name.** "Olive" in Figma is sample text.
6. **Everything is free** (D-011). Premium and Shop stay hidden behind the access switch.

## Founder decisions needed
See the conversation; each answer gets a D-row:
- **Scope:** which release each section ships in. Figma has P1 and P2 sections such as Flock, Shop, Insights and the evening routine.
- **Tabs:** 5 (Home, Memorize, Confess, Alarms, Me) instead of 4. This bumps the navigation contract.
- **Colors:** the new blue palette (`#1688C7` primary). It supersedes D-023's olive primary and bumps the tokens contract.
- **Journey progress:** by Scripture days with no energy or timers (Figma), or by flights (current D-019 backend).
- **Onboarding questions** (reason, obstacles, familiarity): what they are stored for, if anything.

## Phases
1. **Foundations:**
   - tokens 2.0 from Figma (colors, type in Inter and Baloo 2, radii, spacing, button depth)
   - static assets exported from Figma into `assets/illustrations/...`
   - a component kit, including bottom sheets, the answer-feedback sheet, celebration layouts, and empty, loading, offline and error states
   - the new tab bar and navigation
2. **Core screens:** Home V2, Memorize (home, path, lesson steps, recital, review, results), Confess (home, daily, session, completion), Alarms (home V2, editor sub-screens, ringing, checks, recital, celebration, troubleshooting).
3. **Onboarding:** the numbered flow, mapped onto today's resume and settlement logic.
4. **Companion and progression screens in scope:** Journey, Dove Profile, Daily Goals, Streak, Activity History, milestone celebrations.
5. **Me and Settings in scope.**
6. **QA:**
   - screenshots compared with Figma
   - the iPhone checklist rerun
   - the alarm-safety tests

**Figma rate limit (Education plan):** agents may run out of Figma calls. Exporting the frames and asset library to `docs/private/figma-export/` lets agents work from files. That folder is private and never committed.

## Tracker
`TRACKER.md` gets one row per screen: Figma ref, route, release, UI, data, tested, deviations. It is built from the audit once the scope decisions are made.
