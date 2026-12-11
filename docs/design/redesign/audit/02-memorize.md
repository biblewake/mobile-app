# Redesign audit 02: the Memorize section

Figma file `XWm4FNdJxwVt4VG5vo8oeV`, pages 33:2 to 69:2 (15 pages). I read them through
`get_metadata`, which gives the layer tree plus each page's "design rationale" or "handoff" notes
frame. I checked them against `artifacts/mobile` on `main` at `85bd103`.

All of these pages are **static mockups**. Every notes frame says that sample values are
illustrative and that nothing is wired.

## The app today

These are the facts the per-page notes below rely on.

- **Routes.**
  - `app/(tabs)/learn/index.tsx` is `UnitPath` for the current unit.
  - `app/(tabs)/learn/[pathway]/[unit].tsx` is a unit path.
  - `app/(activity)/lesson/[pathway]/[unit]/[passage].tsx` hosts `LessonFlow`.
  - `app/(activity)/review.tsx` hosts `ReviewFlow` and handles the empty state.
  - `app/(activity)/results.tsx` renders `ResultsBody`.
  - The tabs are `index`, `learn`, `alarms` and `me`. Figma's tab bar is Home / Memorize /
    **Confess** / Alarms / Me, which is five tabs. The app has no Confess tab; confession lives at
    `app/(activity)/confession`.
- **Content.**
  - One shipped unit: `rooted-in-the-word/unit-01` "God's Love". Its six passages are John 3:16,
    1 John 4:19, Romans 5:8, Jeremiah 31:3, Lamentations 3:22-23 and Romans 8:38-39
    (`fixtures/content/unit-01-gods-love.json`, migration `013_seed_content_unit_01.sql`).
  - Edition `RELEASE_EDITION = "engwebp"` (WEB, D-008).
  - The model is **pathway, then units (4-7 passages each), then passages**. Figma has no unit
    layer: a pathway is a flat list of 8 verses.
- **Lesson engine** (`lib/learn/exercises.ts` `buildLesson`).
  - Steps in order: `read_aloud`, `chunk_reveal`, `arrange_phrases`, `missing_words` level 1
    (choice), `missing_words` level 2 (choice, or typed if the user prefers typing), a third
    `missing_words` level 2 (typed) when difficulty is 4 or higher, `first_letters` (a scored
    *practice* recital), then `recall` (`lesson_recall`, unaided).
  - `brief` lessons run `read_aloud`, `arrange_phrases`, `missing_words` level 1 and `recall`.
  - Stages: discover, learn, reconstruct, recall.
- **Review** (`buildReview`).
  - Memorized and strong: recall only.
  - Practicing, or the last result was in the practice band: `first_letters`, then recall.
  - Relearning: `missing_words` level 2, then `first_letters`, then recall.
- **Feedback.**
  - `FeedbackPanel` (`features/learn/lesson/frame.tsx`) replaces the footer after Check. It has
    two tones, `success` (olive) and `retry` (clay). There is no red and no error buzz.
  - Typed blanks can be graded `close` (a near spelling), which still counts as correct but is
    flagged.
  - Recitals report `passedWithSlips` and `near_miss` (another translation's wording), and show a
    marked verse plus a "words to practise" line.
- **Mic and input** (`RecitalInput.tsx` with `planRecitalInput`).
  - Recorder states: idle, starting, recording, transcribing.
  - Plan reasons: `speech`, `retry_speech` (after `empty_transcript`, `bad_audio`, `timeout` or
    `server`), `prefers_typing`, `no_microphone`, `offline` (typed, `scoredOffline: true`),
    `transcription_unavailable` and `too_many_tries` (after 2 failed speech tries).
  - After Stop, the transcript is shown and a separate **Check** button scores it. That is two
    steps.
- **Mastery** (`lib/learn/scheduler.ts`).
  - Statuses: `new`, `learning` (lesson done), `practicing` (one or more unaided attempts),
    `memorized` (**successful unaided recall at 0.9 or above on 2 distinct local days**) and
    `retained` (a later success day 14 or more days after the one before it).
  - `isDue` is a separate flag.
  - Intervals: 1, 3, 7, 14, 30, 60, 120 and 180 days.
  - Hinted recalls (a peek) never count (`summarizeLesson`).
- **Not built.**
  - Personal library, My Scriptures, Add Scripture, Explore, other pathways, Scripture Details,
    recall history and verse search.
  - On-device verse text exists only for bundle passages.
  - Passage paths are `<pathway>/<unit>/<slug>`, so a personal verse has no path yet.
- **Companion.** The dove is user-named (the suggestions include "Olive"). Figma hard-codes
  "Olive".

---

## 33:2 Memorize Home (V1, "Rooted in the Word")

- **Frames:** `33:3`, a single screen. This is the **alternative**; V2 (35:2) is the evolution.
  The V2 notes say V1 stays unchanged.
- **Notes:**
  - It is a learning hub, not a story map.
  - "Continue" works the next assigned verse. "Review" is driven by scheduler due items, with an
    empty or done state when nothing is due.
  - Pathway progress counts *introduced* verses.
  - The library separates Learning from Retained using delayed-recall criteria. One recital is
    not retention.
- **Components:**
  - Streak pill.
  - Active pathway card: 8-segment progress bar, "Next verse" with a time estimate, and a
    "Continue memorizing" button.
  - Review card ("2 verses ready", "About 1 min").
  - Mastery metric symbols `Memorize / Mastery metric / Learning|Retained` (`33:56`, `33:62`).
  - Library summary and an Explore row.
  - 5-tab bar.
- **Sheets/modals:** none.
- **Assets:** dove "curious companion", soft daylight ellipse.
- **Data needed, and whether the app has it:**

  | Data | In the app? |
  |---|---|
  | Next passage, per unit | Yes: `UnitPath` / `planDay` |
  | Streak | Yes: home/server |
  | Due count | Yes: `useDueReviews` |
  | Count of introduced passages | Yes: `finished` set |
  | Library counts | No library |
  | Minutes estimate per verse | No |

- **Maps to:** `app/(tabs)/learn/index.tsx`. This replaces the `UnitPath`-only screen.
- **Not drawn:**
  - No-due-review state for the review card.
  - Pathway complete / unit complete.
  - Loading and offline states.
  - First-run state with nothing introduced.
  - How units appear inside a pathway.

## 35:2 Memorize Home V2 ("The Scripture path"), the final candidate

- **Frames:** `35:3`, a single screen. **V2: treat it as the final.**
- **Notes:**
  - The landscape is a thematic header, not a region unlock, and is separate from the Journey.
  - Shows introduced, current and upcoming passages inline; "View all" opens the full pathway.
  - A compact due-review strip sits above the path, and the scheduler decides what is due.
  - Checkmarks mean *introduced*, not memorized.
- **Components:**
  - Full-bleed header: mountain art, readability gradient, waving dove, and a "2 of 8 introduced"
    bar.
  - Due-review strip.
  - Vertical path: nodes ✓ / ✓ / current card "Next up · 3 min" with a "Continue memorizing"
    button / 4, plus a connector line and row chevrons.
  - Shortcut tiles: My Scriptures ("5 verses · 2 retained · 3 learning") and Explore.
- **Sheets/modals:** none.
- **Assets:** mountain landscape (full-bleed), waving dove (separate layer).
- **Data needed:** as for V1, plus per-row status. The app has `finished` and `statusOf`.
- **Maps to:** `app/(tabs)/learn/index.tsx`. It replaces `UnitPath`/`PathNode`, and the vertical
  list is close to the current path concept.
- **Not drawn:**
  - Locked-node treatment. The app unlocks in order; Figma allows "practice anytime" on
    introduced rows.
  - Review strip hidden or empty.
  - Unit boundaries.
  - Long references wrapping at large text sizes.
  - Header behaviour when more than 8 passages exist.
  - "2 retained" must be defined against app statuses. See conflict C3.

## 37:2 Memorization Pathway ("Rooted in the Word"), full curriculum

- **Frames:** `37:3`, a single screen.
- **Row symbols (states):**
  - `Verse row / retained` (`37:33`)
  - `Verse row / review` (`37:42`)
  - `Verse row / current` (`37:51`)
  - `Verse row / upcoming` (`37:61`)
- **Notes:**
  - Opened by "View all" from V2.
  - Retained and review-due are independent states.
  - Tap an introduced passage to see details or practise. Upcoming passages are previewable.
  - A due review can be started from its row.
  - The sticky CTA resumes the recommended new verse.
  - The last four references and the 8-verse curriculum are proposed, not final.
- **Components:**
  - Header art with back button, "Foundations · 8 verses", and progress with %.
  - Sequence connector and 8 verse-row instances.
  - Sticky "Practice John 3:16" with "about 3 min".
- **Sheets/modals:** none.
- **Assets:** mountains, waving dove.
- **Data:**
  - Per-passage status and due state: yes (`byPath`, `isDue`).
  - Proposed references: Psalm 119:105, Psalm 23:1, John 3:16, Romans 5:8, 2 Corinthians 5:17,
    Hebrews 11:1, Philippians 4:13 and Philippians 4:6-7. **Only John 3:16 and Romans 5:8 exist
    in content.**
- **Maps to:** `app/(tabs)/learn/[pathway]/[unit].tsx`. The route is currently per unit, so it
  would need a per-pathway route (new) or a per-unit equivalent.
- **Not drawn:**
  - Unit sections.
  - The row states `learning`, `practicing` and **`memorized`** (Figma has only retained / review
    / current / upcoming).
  - Locked or not-yet-available rows.
  - Upcoming-preview sheet.
  - Long passages such as Romans 8:38-39 in a row.

## 39:2 Explore Pathways

- **Frames:** `39:3`, a single screen.
- **Collection symbols:** Peace in the Storm, Identity in Christ, Faith for Every Day, Psalm 23
  (`39:44` to `39:100`).
- **Notes:**
  - Each collection is a memorization pathway.
  - Foundations first: preview is open, but the active pathway switches only after Foundations.
  - Filters (All / By theme / By passage) change the catalogue, not learning state.
  - Tapping a collection opens Pathway Details.
- **Components:**
  - Sky header.
  - "Your current pathway" card with cover and progress.
  - Filter chips.
  - 2-column collection cards.
  - "Start strong, then explore" guidance card.
- **Sheets/modals:** none.
- **Assets:** cloud accent, mountain cover thumbnail, 4 collection covers with collectible art.
- **Data:** a pathway catalogue with theme/passage type, cover art, verse counts and an
  availability rule. **The app has none of these**: one pathway, one unit, no catalogue API.
- **Maps to:** new, for example `app/(tabs)/learn/explore.tsx`.
- **Not drawn:**
  - Loading and offline states.
  - Empty filter results.
  - Locked vs available badges on cards.
  - "Coming soon" for unpublished content.
  - Content-review status: only `published` content may show (content-schema).

## 41:2 Pathway Details (V1), preview and ready

- **Frames:**
  - `41:3` preview: Foundations not finished, CTA "Continue Foundations".
  - `41:107` ready: "Start pathway", with "previously learned verses stay in review".
  - These are the alternative to V2 (43:2).
  - Row symbol: `Scripture preview row` (`41:38`).
- **Notes:**
  - Show theme, verse count, session length and every reference.
  - Tapping a row previews the passage "in the chosen translation".
  - Starting a pathway changes only the active recommendation. It never removes saved passages or
    due reviews, and must not create duplicate memory records.
- **Components:**
  - Full-bleed shore art with dove holding a branch.
  - Metadata chips ("6 verses", "1-3 min / practice").
  - 6 preview rows.
  - Enrollment footer with a prerequisite progress bar.
- **Sheets/modals:** the row-tap verse preview is implied but **not drawn**.
- **Assets:** shore landscape cover, dove with branch.
- **Data:** a pathway catalogue entry, references, prerequisite rule and an active-pathway pointer.
  **None of this is in the app.**
- **Maps to:** new, for example `app/(tabs)/learn/pathway/[pathway].tsx`.
- **Not drawn:**
  - Verse preview sheet.
  - Already-active state.
  - Completed-pathway state.
  - Offline/download state (content is downloaded per unit).

## 43:2 Pathway Details V2 (illustrated collection), the final candidate

- **Frames:**
  - `43:3` preview.
  - `43:172` ready.
  - **V2: treat it as the final.**
  - Six `Pathway V2 / Scripture card / <ref>` symbols.
- **Notes:**
  - The title sits inside the scene.
  - Six cards, each with symbolic art, theme and order. Tapping one opens the verse preview.
  - Use a scrolling grid at large text sizes.
  - Artwork associations are illustrative.
- **Components:**
  - Immersive cover with a floating commitment pill.
  - 2×3 card grid.
  - The same enrollment footer as V1.
- **Sheets/modals:** verse preview, implied and **not drawn**.
- **Assets:** shoreline, dove with branch, **6 per-verse symbolic illustrations**. That is a new
  asset family.
- **Data and route:** as for 41:2.
- **Not drawn:**
  - Preview sheet.
  - Large-text layout.
  - Collections with more than 6 verses.

## 47:2 Learning Session, the lesson flow

- **Frames:** six states in a 4-stage flow.
  - `47:3` Read
  - `47:44` Fill the gap: selection
  - `47:96` Correct answer
  - `47:149` Try again
  - `47:202` Recall with first-letter hints
  - `47:252` Ready for voice recital
  - Symbol: `Learning / Word option` (`47:42`).
- **Notes:**
  - Read the full text, then retrieve selected words from 3 chunks, then rehearse with first
    letters.
  - Word choices are an early scaffold. **First-letter rehearsal is self-reported, not scored.**
  - After a miss, show the correct word and allow a retry. No lives, XP loss or timers.
  - One state machine that saves stage, chunk and attempts on exit.
  - Hints are never mastery.
  - Award once on completion.
- **Components:**
  - Close ✕.
  - **4-segment** stage progress with "n of 4" and the pathway label.
  - Step eyebrow ("STEP 2 · RETRIEVE").
  - Scripture card with a **translation chip "KJV"**.
  - Inline blank in the phrase, and a 2×2 word bank.
  - Olive encouragement card.
  - Sticky footer with primary and secondary links:
    - "I already know this verse"
    - "Show me a hint"
    - "Read the full verse"
    - "Practice with missing words again"
    - "Use typed recall instead"
- **Sheets/modals:** **none.** Feedback is drawn as a whole-screen state change: the title becomes
  "That's right!" or "Let's try that again", and the Olive line and footer CTA change. There is no
  bottom sheet.
- **Assets:** Olive expressions (neutral, celebrating), character halo.
- **Data:** passage text, chunks and distractors. The app has them, but **in WEB**. The mock text
  is KJV John 3:16, including "only begotten Son".
- **Maps to:** `app/(activity)/lesson/[pathway]/[unit]/[passage].tsx`, which hosts `LessonFlow`.

**Exercise kinds: engine vs Figma**

| Engine kind (stage) | Figma | Gap |
|---|---|---|
| `read_aloud` (discover) | `47:3` Read | Drawn. The "I already know this verse" skip has no engine support (no skip-to-recall path). If added, it must not produce mastery evidence. |
| `chunk_reveal` (learn) | **Not drawn** | Needs a design: show a chunk, say or type it back (scored in practice mode). |
| `arrange_phrases` (reconstruct) | **Not drawn** | Needs a design: shuffled phrase tiles, an answer tray, and `gradeArrange` `firstWrong` feedback. |
| `missing_words` level 1, choice | `47:44`, `47:96`, `47:149` | Figma shows one blank per phrase, "phrase 1 of 3". The engine builds blank segments over the whole passage at that level with shuffled options. The layout must handle several blanks per screen, or the engine must change. |
| `missing_words` level 2, choice or **typed** | **Typed blanks not drawn** | Needs an inline text field per blank, with keyboard and `close` (near spelling) feedback. |
| `first_letters` | `47:202` | Figma says self-reported and not scored, with "I'm ready to recite". **The engine scores it as a `practice` recital (mic or typed) with feedback.** Pick one approach. |
| `recall` (`lesson_recall`) | `47:252` handoff, then 51:2 | Drawn across two pages. |

**Progress model mismatch:** Figma uses 4 fixed stages. The engine has 7-8 exercises per full
lesson and 4 in a brief one. Map the bar to stages (`exercise.stage`) or to exercise count
(`sessionProgress`).

**Answer feedback (correct / close / wrong): what is missing**

- **Correct:** drawn as a full-screen state. The app uses `FeedbackPanel` `success` in the footer.
  Decide between a bottom sheet and a screen state, then draw it once as a reusable component.
- **Close:** **not drawn.** It covers:
  - a typed blank with a near spelling (`BlankGrade.close`), shown as correct with the right
    spelling;
  - a recital `passedWithSlips`;
  - a `near_miss` (another translation's wording).
- **Wrong:** drawn for a word choice only ("The correct word is loved"). Not drawn for:
  - arrange (first tile out of place);
  - typed blank;
  - recital fail. Here the app shows the marked verse and "words to practise", in clay with no
    red.
- **Not drawn anywhere:** the bottom-sheet component itself (tone, icon, title, body slot,
  primary CTA, haptics, `accessibilityLiveRegion`), reduced motion, and large text.

**Other states not drawn:**

- Hint states: the "Show me a hint" result, and the recall "peek", which makes the recall hinted.
- Exit-confirmation sheet when ✕ is tapped mid-lesson. The notes say "save and exit", but the
  app's `LessonFlow` sends nothing on early close and does not persist mid-lesson.
- Resume-session state.
- Brief (onboarding) lesson variant.
- Multi-verse passages (Lamentations 3:22-23, Romans 8:38-39) in every card.

## 51:2 Voice Recital

- **Frames:** six states.
  - `51:3` Ready (mic off)
  - `51:48` Listening (timer, waveform)
  - `51:119` Checking
  - `51:164` Need a little help (options: try without hints / first-letter hints / read again)
  - `51:227` Audio not clear (retry, "No score recorded")
  - `51:271` Typed recall (accessibility)
- **Notes:**
  - No words, cues or live transcript during independent recall. The user starts and finishes.
  - The waveform comes from real mic levels; the timer is elapsed time, not a deadline.
  - Ask for permission when needed, and offer settings or typed recall when denied.
  - Align tokens to the translation. Low audio or recognizer confidence means an unscored retry.
  - Hints go back to assisted practice; a fresh attempt is needed before an unaided score.
  - Valid assessment leads to Session Results.
  - Explain audio handling before asking permission.
  - Typed recall with autocorrect off.
- **Components:**
  - Reference-only header ("John 3:16 · **KJV** · From memory").
  - Concentric-halo mic button.
  - Recording status pill with timer.
  - 25-bar level meter.
  - Processing dots.
  - Help option list.
  - Multiline response field.
  - Footer links: "Use typed recall instead", "Open recital support", "Stop and try again",
    "Cancel & return to practice", "Switch to voice recital".
- **Sheets/modals:** "Open recital support" leads to the help state, drawn as a full screen.
  **The permission-explainer sheet is not drawn.**
- **Assets:** mic halo, Olive.
- **Data:** the scorer, `planRecitalInput` and `useVoiceRecorder` all exist. Two things don't:
  - **Live mic levels are not exposed** by `useVoiceRecorder`, so the waveform needs a new metering
    API.
  - The app has no network-state module (see the recital.ts comment), so the app learns it is
    offline from a failed request.
- **Maps to:** the `recall` and `first_letters` steps inside `LessonFlow` (`RecitalStep` and
  `RecitalInput`). Not a separate route.

**Mic states vs `planRecitalInput`**

| App state / plan reason | Figma | Gap |
|---|---|---|
| idle / `speech` | `51:3` Ready | Drawn |
| `starting` | No | Brief spinner state |
| recording | `51:48` Listening | Drawn, but needs level metering |
| transcribing | `51:119` Checking | Drawn. Figma's "Finish & check" combines stop, transcribe and score. **The app stops, shows "heard" text, then needs a separate Check tap.** Align the flow. |
| `retry_speech` (`empty_transcript` / `bad_audio` / `timeout` / `server`) | `51:227` Audio not clear | Drawn for unclear audio. No separate wording for timeout or server trouble. |
| nothing heard after scoring (`heard: false`) | Covered by `51:227` | OK |
| `prefers_typing` | `51:271` | Drawn |
| `no_microphone` (permission denied) | **No** | Needs a permission-denied state, a pre-permission explainer, and an "Open Settings" CTA. |
| `offline`: typed fallback, `scoredOffline` | **No** | Needs typed recall with an "offline, typing instead" banner. Typing is all that happens; there is no retry-speech option. |
| `transcription_unavailable` | **No** | Same banner pattern, different copy. |
| `too_many_tries` (2 failed tries) | **No** | Typed-first after 2 failures. |
| Typed "speak instead" when speech is available | `51:271` "Switch to voice recital" | Drawn |
| Recital result (pass / slips / fail) inside the lesson | Not on this page | Figma sends a valid assessment to Session Results (60:2). **The app shows `FeedbackPanel` inline and continues.** Decide. |

Also not drawn:

- Interruption (phone call, app backgrounded) while recording.
- The "Try without hints" path after help was used.
- Multi-verse references.

## 55:2 Review (V1)

- **Frames:** five states.
  - `55:21` Queue, 2 due
  - `55:82` Review recital, verse 1 of 2
  - `55:157` Recall feedback: one missed word
  - `55:198` Review complete
  - `55:242` All caught up
  - Row symbols: `Review / Queue row` (`55:3`, `55:12`).
- **Notes:**
  - One adaptive queue across every pathway *and saved verse*.
  - **Review starts with unassisted recall** and reuses the Voice Recital states, with "1 of 2"
    progress.
  - Show expected and recognized text after assessment. Label missed words with text as well as
    colour.
  - Retrying after seeing the answer is practice; keep the first unaided result for scheduling.
  - The goal is complete after the queue is processed, not after perfect scores.
  - XP once per activity.
- **Components:**
  - "Review garden" hero card with count, time estimate and "Start review".
  - Due queue rows.
  - "Coming up" row.
  - Explanation card.
  - Recital (reused).
  - Result card ("8 of 9 words matched · 89%").
  - Correct verse with a missed-word legend.
  - "What we heard" panel.
  - Completion tiles ("Recalled well" / "Needs reinforcement").
  - Next-review schedule card.
  - Caught-up hero.
- **Sheets/modals:** none.
- **Assets:** mountains, waving / curious / happy Olive.
- **Data:**
  - Due list: yes (`useDueReviews`, current unit only).
  - Upcoming reviews by date: derivable from `dueOn`.
  - Per-verse score and word results: yes (`RecitalScore.words`).
  - Recognized transcript: on the device only. Fine to show locally, never send (rule 7).
- **Maps to:**
  - `app/(activity)/review.tsx`: loading, empty, then `ReviewFlow`.
  - The queue overview ("Start review") is **new**. Today the route goes straight into the flow.
  - Complete leads to `results.tsx`.
- **Conflicts:**
  - Figma says review always begins with unaided recall. **`buildReview` adds warm-ups first for
    practicing or relearning passages** (first letters, missing words).
  - The app's queue is the current unit only. Figma wants all pathways plus saved verses.
  - `DEFAULT_MAX_REVIEWS = 5` cap and overflow ("left for another day") are not drawn.
- **Not drawn:** warm-up steps within review, the capped-queue message, an overdue badge, review
  during offline.

## 58:18 Review Home V2 ("Remember for life"), the final candidate for the queue overview

- **Frames:** `58:19`, a single screen. **V2: the final for the overview.** It reuses V1's
  recital, feedback, complete and caught-up screens.
- **Symbols:** `Forecast / Today|Upcoming` (`58:44`, `58:48`).
- **Notes:**
  - A 5-day forecast of estimated scheduled reviews, not a streak.
  - "Review 2 verses" opens Review Recital `55:82`.
  - The queue is independent of the active pathway.
  - Unaided first attempt and delayed recall set intervals.
  - Audio uncertainty is unscored.
- **Components:**
  - Full-bleed green header with headline and dove.
  - 5-day forecast strip.
  - Due rows.
  - Spaced-repetition explainer.
  - Library link.
  - Sticky "Review 2 verses" with "voice or typing".
- **Sheets/modals:** none. The future-day preview is implied but not drawn.
- **Data:** the forecast is derivable from every passage's `dueOn`, but the client only has
  progress for synced history.
- **Maps to:** `app/(activity)/review.tsx`, as a new pre-flow overview state.
- **Not drawn:** empty forecast, more than 5 due (the cap), the future-day tapped state.

## 60:2 Session Results (V1)

- **Frames:**
  - `60:15` Full recall
  - `60:78` Needs reinforcement
  - `60:137` Word-level feedback ("Recital details")
  - These are the alternative to V2, except that `60:137` is **reused by V2**.
  - Symbols: `Recall / strong|reinforce` and `Practice reward` (`60:3` to `60:11`).
- **Notes:**
  - A short celebration that respects reduced motion.
  - Match against the selected translation: KJV John 3:16 has 25 words, so 22 of 25 is 88%.
  - **A first unaided success may be "Familiar". "Retained" needs delayed recall.**
  - Schedule a review even after a perfect match.
  - +20 XP once, never per retry.
  - Weak recall leads to targeted practice or "finish for now".
- **Components:**
  - Celebration hero with stars.
  - Outcome tiles.
  - Memory status row ("Familiar · Initial recall achieved · Next review: tomorrow").
  - "Today in the Word" 3-goal bar.
  - Details link.
  - Highlighted verse.
  - "What we heard".
  - "Speech recognition can make mistakes" disclaimer.
- **Sheets/modals:** none.
- **Assets:** Olive happy and curious, star accents.
- **Data:**
  - XP: yes (`ResultsBody`, after settlement; shows "syncing" until then).
  - Passage status: yes.
  - Daily goals (3): **not a concept in the app.**
  - Next-review date: from settled progress only.
  - Word results: in `RecitalScore`, but **`FinishedActivity` does not carry word results to the
    results screen.**
- **Maps to:** `app/(activity)/results.tsx` with `ResultsBody`. `60:137` is new, a details
  sub-screen or sheet.
- **Not drawn:**
  - **"Saved, syncing"** state (XP still pending), which the app has today.
  - Multi-passage review results.
  - Readiness/energy tile (the app shows `results.readiness`).
  - Offline-scored badge.
  - "Practice missed words" target. No engine mode exists for practising only the missed words.

## 62:2 Session Results V2 ("Celebrate every step"), the final candidate

- **Frames:**
  - `62:18` Complete, strong recall
  - `62:61` Streak extended (conditional)
  - `62:128` XP detail and companion growth (from the XP tile)
  - `62:165` Complete, reinforce
  - Symbols: XP reward, Strong recall, Recall to reinforce, Weekday marker.
  - **V2: treat as final.** It reuses `60:137` for details.
- **Notes:**
  - Duolingo-inspired hierarchy.
  - Show 01 or 04 after each session. Show 02 only when today's streak starts or extends. 03 is
    an optional detail.
  - Real level-ups use the existing milestone celebration.
  - Rive: bounce, star accents, XP count-up, streak 7 to 8, in about 1.5-2 s, with
    reduced-motion end states. Continue works at once.
  - No claim gate.
- **Components:**
  - Full-screen colour field.
  - Large Olive.
  - Reward tiles.
  - Status line ("Familiar · Next review tomorrow").
  - Week strip.
  - Streak numeral.
  - Companion level bar ("Level 2 to 3, 180/200 XP").
  - 3D button with a "depth" lip.
- **Sheets/modals:** none.
- **Assets:** Olive celebrating / happy / curious, as a **Rive placeholder**; stars; flame icon.
- **Data:**
  - Streak: yes, server home (`useServerHome`).
  - XP: yes, after settlement.
  - Companion level / XP to the next level: check `features/companion`. It is likely partial.
  - The streak-extended flag comes from settlement reactions (`lib/companion/settlementReactions`).
- **Maps to:** `app/(activity)/results.tsx`. Frames 02 and 03 are new conditional steps or
  sub-screens.
- **Conflicts:**
  - "Olive is growing!" must use the **user's dove name**.
  - The XP shown before settlement must follow the app's "syncing" rule (rule 6: rewards come
    from the server).
- **Not drawn:** pending/offline XP, review-session results (several verses), the alarm-recital
  variant.

## 64:2 My Scriptures (personal library)

- **Frames:** `64:3` All verses, `64:167` Empty library.
- **Symbols:**
  - Retained / In progress summary tiles.
  - Five `My Scriptures / Verse / <ref>` rows (Psalm 23:1, Psalm 119:105, John 3:16, Romans 8:1,
    Psalm 4:8).
- **Notes:**
  - Every saved or introduced Scripture stays accessible across pathways.
  - **Retained and In progress are mutually exclusive.** In progress covers Learning, Familiar,
    Needs practice and saved-but-not-started.
  - Due is an overlapping filter.
  - Search by reference or wording; sort by recent, due, Bible order or added.
  - Add by validated reference, with no duplicates.
  - Saving gives no XP or mastery.
  - "Review due" opens `58:19`.
- **Components:**
  - Header with "+ Add" and a big count.
  - Summary tiles.
  - Search field.
  - Filter chips (All / Due / Retained / In progress).
  - Sort control.
  - Verse rows.
  - Fixed "Review 2 due" footer.
  - Empty state: "Learn your first verse" and "Add a personal Scripture".
- **Sheets/modals:** the sort menu is implied ("Recently practiced ⌄") and not drawn.
- **Assets:** mountains, library dove, olive leaf.
- **Data:** saved-verse records, search index and a "date added" field. **None exist.** Progress
  rows exist per passage path, but only for pathway passages.
- **Maps to:** new, for example `app/(tabs)/learn/library.tsx`.
- **Conflicts:** "Retained" here must mean app `retained`, or app `memorized` too. See C3.
- **Not drawn:** search with no results, loading, filter with no matches, sort sheet, swipe/remove
  a saved verse.

## 66:2 Scripture Details

- **Frames:** `66:17` Retained with review due, `66:91` Context expanded.
- **Symbols:** Declare, Assign alarm, and compact actions Declare / Confess / Set alarm
  (`67:14` to `67:36`).
- **Notes:**
  - Large original text from the chosen translation.
  - A retained verse can be due.
  - Show the last valid unaided recall and next review, with no invented strength percentage.
  - Declare reads the text aloud.
  - Confess opens a *separately labelled* first-person confession.
  - Set alarm opens the alarm editor with this reference.
  - Context is optional, editorially checked, and never presented as Bible text.
  - Recall history lists past unaided attempts.
  - Reading alone changes nothing.
- **Components:**
  - Editorial passage card with a **"KJV" chip**.
  - Mastery card ("Retained · Review due · Last recall 100% · 7 days ago · Next review Today").
  - 3 compact action tiles.
  - Context accordion with "Reflect".
  - "Read Psalm 119:105-112" row.
  - Recall-history row.
  - Sticky "Review from memory".
- **Sheets/modals:** none drawn. The context opens as a second state.
- **Assets:** mountains strip, olive leaf.
- **Data:**
  - Status and due: yes.
  - Last score: yes (`lastScore`).
  - Last-recall date: partly (`lastScheduledOn`).
  - Recall history list: per-attempt history is in server `LearningHistoryEntry`, so it is
    derivable.
  - Context/explanation text: the bundle has an explanation field (exercises.ts mentions "Context
    and explanations come from the bundle"). Verify that it exists per passage.
  - **Surrounding passage text** (verses 105-112): not in bundles.
  - Confession: yes (`lib/learn/confession.ts`).
  - Alarm editor prefilled with a reference: the alarm verse picker is `lib/learn/alarmVerses.ts`.
    Check that it accepts a reference.
- **Maps to:** new, for example `app/(tabs)/learn/verse/[passage].tsx`.
- **Not drawn:** recall-history screen, Declare playback state, new / learning / practicing /
  memorized variants of the mastery card, and the "Not started" (saved only) variant.

## 69:2 Add Scripture

- **Frames:**
  - `69:27` Search and discover
  - `69:93` Keyword results ("peace")
  - `69:146` Preview and save
  - `69:185` Saved, success
  - Symbols: 4 result rows (Isaiah 26:3, Philippians 4:7, John 14:27, Psalm 4:8).
- **Notes:**
  - Normalize references. Reference mode resolves one verse; keyword mode searches the selected
    translation.
  - Themes are curated.
  - Use the user's default translation and allow a temporary change.
  - **Pull licensed canonical text, not AI-generated wording.** Preview before saving.
  - One record per user, verse and translation; an already-saved verse opens Details.
  - No XP or due date for saving.
  - Needs loading, invalid reference, no-match and offline states.
  - "Start memorizing" opens a Learning Session for that verse.
- **Components:**
  - Search field with a "Go" button.
  - Mode segmented control (Reference / Keyword).
  - **Translation selector "KJV ⌄"**.
  - Discovery card.
  - Theme tiles (Peace / Faith / Strength / Identity).
  - Suggested reference.
  - Result rows with verse text.
  - Preview card.
  - "What happens when you save" card ("Status: Not started").
  - "Read in context" row.
  - Success hero.
  - "Start memorizing" and "Back to My Scriptures".
- **Sheets/modals:** translation picker (implied, not drawn).
- **Assets:** mountains, Olive happy, olive leaf.
- **Data the app lacks:**
  - A full WEB verse corpus to search. Only `unit-01` is seeded.
  - Book-name and abbreviation normalization per locale.
  - A keyword index.
  - A saved-verse table.
  - A personal `PassagePath` scheme.
  - Chunks and near-misses for arbitrary verses. The engine needs `chunks[edition]`; a saved
    verse would fall back to one chunk, which breaks arrange and missing-words quality.
- **Maps to:** new, for example `app/(tabs)/learn/add.tsx`.
- **Rule check:** the flow *selects* a verse from search results. Nothing is typed as Scripture
  text, which fits the rule. But the translation selector and KJV text break D-008 (see C1).
  Search must run over seeded WEB `engwebp`.
- **Not drawn:** every state the notes list (loading, invalid reference, no matches, offline,
  already saved), the translation picker, and multi-verse ranges.

---

## Conflicts with product rules

- **C1. D-008, Scripture is WEB only.**
  - Every Scripture surface in this section shows **KJV**: 47:2, 51:2, 55:2, 60:2, 62:2, 64:2,
    66:2, 69:2. That includes the "KJV" chips, "KJV · From memory", and KJV wording ("only
    begotten Son", "Thy word is a lamp").
  - Add Scripture has a **translation selector**.
  - The 60:2 notes base word counts on KJV (25 words).
  - Fix: use `engwebp` text everywhere, label it "WEB" (or drop the chip while only one edition
    exists), remove the selector, and recompute the samples. The WEB John 3:16 text differs, and
    "only begotten" is a near-miss in the content.
- **C2. Mastery needs unaided recall on 2 days.**
  - Figma's notes are on the right side ("do not equate one recital with retention"). But the
    labels don't match the app's `new`, `learning`, `practicing`, `memorized`, `retained`.
  - Figma's "Familiar" after the first unaided success maps to `practicing`.
  - There is **no "Memorized" label anywhere**, and that is the main milestone (`verse_mastered`).
- **C3. Library counts.**
  - Figma's "Retained" (V1/V2 home, My Scriptures, Details) must state whether it counts
    `memorized + retained`, or only `retained` (the 14-day gap).
  - The app's `retained` is rare early on, so counts showing "2 retained" after a few days would
    be wrong unless it means memorized.
- **C4. Review starts unaided** (55:2 notes) vs `buildReview` warm-ups. Warm-up then recall is
  still honest, because only the unaided recall counts, but the flow and screens differ.
- **C5. First letters scoring.** Figma: self-reported, not scored. App: a scored `practice`
  recital.
- **C6. Recital result placement.** Figma: a valid assessment goes to the Session Results screen.
  App: inline `FeedbackPanel`, then the lesson continues and settles. Results come after the whole
  lesson.
- **C7. Add Scripture.** The design fits "pick, don't type". But it assumes a full-Bible searchable
  WEB corpus and per-verse learning content, which the content model (pathway/unit/passage,
  reviewed before publish) doesn't support. The content-review step for user-chosen verses
  (chunks, near-misses) is undefined.
- **C8. Navigation.** The 5-tab bar with a Confess tab differs from the app's 4 tabs. That is a
  shell decision for another audit. "Olive" is hard-coded; the dove is user-named.
- **C9. Curriculum.** Figma's 8-verse "Rooted in the Word" list differs from the seeded unit-01
  (6 passages, God's Love), and Figma has no units.

## What the real app needs that is not drawn (consolidated)

1. **Step designs:** `chunk_reveal`, `arrange_phrases`, typed `missing_words` (including the
   `close` spelling note), several blanks in one passage, and the scored `first_letters` recital.
2. **Answer-feedback bottom sheet:** one component with **correct / close / wrong** tones, used by
   every step. It needs per-kind body content:
   - word chosen;
   - arrange `firstWrong`;
   - typed spelling;
   - recital marked verse with "words to practise";
   - near-miss note.

   Plus haptics, live region and reduced motion.
3. **Mic states:**
   - starting;
   - permission explainer, then denied with an "Open Settings" CTA;
   - offline typed fallback (banner);
   - transcription unavailable;
   - too many tries;
   - recording interrupted.

   Also decide on a one-tap "Finish & check" or the current stop-then-check.
4. **Session chrome:** exit-confirm sheet, resume, progress mapped to 7-8 exercises, the brief
   onboarding lesson.
5. **Results:** "saved, syncing" XP, review-session (several verses) results, offline-scored
   indicator, the "Memorized" milestone moment.
6. **Review:** warm-up steps, daily cap/overflow, overdue.
7. **Library/Add/Details:** search states, sort sheet, translation chip rules, "Not started" and
   per-status variants, recall-history screen.
8. **Multi-verse passages** (Lamentations 3:22-23, Romans 8:38-39) in every Scripture card.
9. **Large text (Dynamic Type) and dark mode** for all of the above.
