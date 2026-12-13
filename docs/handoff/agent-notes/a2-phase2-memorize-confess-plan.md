# A2 Phase 2 plan: Memorize and Confess (G3.5), 2026-12-12

This is a plan only. No route has been edited. Work starts after A5's five-tabs PR merges, because that PR moves `learn` to the Memorize tab and adds the Confess tab root.

**Sources**
- `docs/design/redesign/audit/02-memorize.md` and `03-confess-alarms.md` §4
- `TRACKER.md`
- D-028 to D-033
- Figma PNGs in `docs/private/figma-export/`: pages 11, 12, 15, 16, 17, 19, 21, 26, 27, 32 and 33

I checked the code against `origin/main` at 6fc557c.

## Facts that shape the split

- **Kit #102 is already on main.** It has `AnswerFeedbackSheet`, `CelebrationLayout`, `ConfirmDialog`, `ScriptureCard`, `SegmentedProgress`, `PathNode`, `Sheet`, `States` and `WeekDots`. I build screens from these and add no new primitives unless a screen needs one.
- **Live mic levels already exist.** `hooks/useVoiceRecorder.ts` already runs with `isMeteringEnabled: true` and exposes `metering`. The audit's "levels not exposed" point is out of date, so the recital waveform can show real levels.
- **Content.** There is one pathway with one unit (`rooted-in-the-word/unit-01`, 6 passages, WEB). Each passage has one confession; confession ids are passage slugs.
- **Confession reward.** Settlement pays once per local day (25 XP), so a 3-item daily session earns XP on the first item and records the other two with no XP. That matches Figma's "XP once" note.
- **No backend change expected.**
  - "Spoken this week" comes from `get_learning_history` (#62).
  - The due-review forecast comes from progress `dueOn`.
  - The daily confession set is chosen on the device, deterministically from the local date.

## PR split

There are six PRs, each on a fresh branch off main.

**1. Memorize Home V2 and Pathway (pages 11, 12, 15)**
- Routes: `(tabs)/learn/index` (or whatever the Memorize tab root is renamed to) and a new per-pathway route that flattens units.
- Contents: header art with "n of N introduced", the due-review strip, the vertical path (✓ introduced / current card / upcoming) and the full pathway with row states.
- Page 15 becomes the pathway's intro or details view for the one pathway, with no catalogue.
- Replaces `UnitPath`/`PathNode` in `features/learn`.

**2. Lesson chrome and steps (page 16)**
- Covers `LessonFlow`, `frame`, `ReadSteps`, `MissingWordsStep`, `ArrangeStep` and `WordTile`.
- Contents:
  - 4-stage progress mapped from `exercise.stage`
  - step eyebrow
  - `ScriptureCard` labelled WEB
  - 2×2 word bank
  - `AnswerFeedbackSheet` (correct / close / wrong) for every kind
  - designs for `chunk_reveal`, `arrange` and typed blanks in the same style
  - an exit-confirm dialog

**3. Voice recital (page 17)**
- Covers `RecitalStep` and `RecitalInput`.
- Contents:
  - ready / listening / checking states, with a level meter driven by `metering` and an elapsed timer
  - "Audio not clear" retry
  - typed recall
- States Figma doesn't draw:
  - starting
  - a permission explainer, then denied with "Open Settings"
  - offline, transcription unavailable and too many tries, all as a typed-fallback banner
- Depends on 2, because they touch the same files.

**4. Review Home V2 and the review flow (pages 18 and 19)**
- Covers `review.tsx` and `ReviewFlow`.
- Contents:
  - a new overview before the flow: 5-day forecast, due rows, the cap message
  - the flow itself, reusing the recital from 3
  - caught-up state
- Depends on 3.

**5. Session Results V2 (page 21)**
- Covers `results.tsx` and `ResultsBody`.
- Contents:
  - celebration, with XP shown only once settled, or "syncing"
  - recall-match tile and status line
  - a streak-extended step shown only on the day's first activity
  - a recital-details sheet: word results kept on the device only, so `FinishedActivity` carries them
- Depends on 2.

**6. Confess tab (pages 26, 27, 32 and 33)**
- Contents:
  - Confess Home V2, with today's 3 confessions and "n of 3"
  - one session engine for N items, extending `confession/[confession]` to a session route: read Scripture, then confess, with the Aloud / Silently / Read it picker in place of the mic and the Paraphrase label kept everywhere
  - completion with a title per mode ("You made time for the Word!" for silent and read)
- Independent of 1 to 5.
- If it gets large, I'll split it into 6a (home) and 6b (session and completion).

**Order**
- 1 and 6 can run in parallel; they touch different folders.
- 2 comes before 3, then 3 before 4.
- 5 comes after 2.
- If one agent does all of it: 1, 2, 3, 5, 4, 6.

## Decisions needed

Each has my recommended default. I'll build with these unless told otherwise.

| # | Question | Recommended default |
|---|---|---|
| Q1 | Status labels (C2 and C3) | `new` "Not started", `learning` "Learning", `practicing` "Familiar", `memorized` "Memorized", `retained` "Retained". Counts say exactly what they count. "Memorized" stays the milestone. |
| Q2 | First-letters step (C5): Figma has it self-reported, the app scores it | Keep the engine: a scored practice recital that never counts as mastery, styled like Figma's hint screen. |
| Q3 | Where the recital result shows (C6) | Inline `AnswerFeedbackSheet`, then the lesson continues. Session Results comes after the whole lesson. |
| Q4 | Review warm-ups (C4) | Keep `buildReview` warm-ups. Only the unaided recall counts, which is honest. |
| Q5 | Stopping a recital | One tap: "Finish & check" stops, transcribes and scores, replacing stop-then-Check. |
| Q6 | Tiles and links with no backing feature in R1: My Scriptures, Explore, Add Scripture, Scripture Details, Explore confessions, My Confessions, Daily reminders | Hide them in R1 (D-028 scope; they aren't in the tracker). The alternative is "Coming soon" tiles. |
| Q7 | Curriculum (C9) | Show the real content: one pathway, unit-01's 6 WEB verses, with no unit headers while there is only one unit. |
| Q8 | Confess mic | No recording (D-028): an Aloud / Silently / Read it picker, and no waveform. |
| Q9 | Daily confessions | 3 per day from published confessions, rotating by local date. XP once a day (settlement already does this). |

Copy rules that apply everywhere:
- WEB everywhere, with no translation chip or picker (D-008).
- The companion's own name, never "Olive" (D-012).
- No "Back to Confess" back control anywhere.
- No back arrows on the ringing flow; that's A3's.

## A0's answer (2026-12-12)

- **Approved:** the plan and the order, and Q1 to Q5 and Q7 to Q9 as the defaults.
- **Q6 is with the founder.** A0 recommends:
  - Build **My Scriptures** (page 22) and **Scripture Details** (page 23) in R1, from Unit 1's real verses and progress.
  - Hide Explore, Add Scripture and Explore Confessions until there is more content and the full WEB seed.
- **Planned as PR 7, built only once A0 confirms.**
  - My Scriptures is the library of introduced and saved passages: Retained and In progress tiles, the Due filter, search over reference and WEB text, and sort.
  - Scripture Details shows the mastery card from progress, recall history from `get_learning_history`, and the Declare, Confess and Set alarm actions.
  - For now, the library lists only introduced pathway passages; there is no saved-verse table until Add Scripture exists.
  - PR 1's My Scriptures tile links to it when it lands; until then the tile stays hidden.
- **Start:** PR 1 and PR 6 together, as soon as A0 says the five-tabs PR has merged.

## D-034 (founder, 2026-12-12)

- **PR 7 confirmed:** build My Scriptures and Scripture Details.
- **Hidden, with no "coming soon":** Explore, Add Scripture, Explore Confessions and My Confessions.
- **Still waiting:** PR 1 and PR 6 start when A0 says the five-tabs PR has merged.
