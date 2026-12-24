# V3 Memorize hand-over (Wave 1), 2026-12-24

| PR | What | State when written |
|---|---|---|
| #129 | Memorize home, Scripture tree, branches | merged |
| #134 | Lesson steps, pause and resume | merged |
| #137 | Celebration: check marks, a theme per use | merged |
| #145 | Reviews, mastery, practice results | open |
| this one | My Scriptures and passage detail | open |

## Where the rules live
- `lib/learn/branches.ts`: branches are content pathways; the home's one next step; when new passages pause (8 due, or one learned today).
- `lib/learn/lessonDraft.ts`: the one paused lesson on a device. Ids, scores and hint counts only.
- `lib/learn/practiceResult.ts` (#145): what a result may say. `lib/celebration/milestoneEvents.ts` names mastery and retention events after the passage.
- `lib/learn/scriptureLibrary.ts`: library filters, search and sort.
- Screens take plain props, so `/dev/memorize`, `/dev/lesson`, `/dev/results` and `/dev/library` can draw every state with sample history. None of them signs in or settles.

## Adding a branch
Publish a unit under a new pathway. The app downloads every visible unit, so the branch appears on the tree (six spots, then the list only), in Confess, in the alarm verse picker and in reviews. No code change.

## Left to do
- **#140 and #145 name mastery events differently.** #140 uses the session id, #145 the passage. The server awards mastery once per passage, so nothing plays twice today. Using `milestoneEvents()` in `wakeEvents` makes that certain.
- `/me/goals` and Home's practice suggestion still read the first unit only. Fine with one unit, wrong with two.
- Add Scripture, whole-Bible search and saving wait for the full text. Sharing is Wave 3.
- `features/memorize/PassageSheet.tsx` (a branch's passage sheet) could become a link to the passage screen.

## Not verified
Any device: microphone and "I didn't catch that", haptics, screen readers, large system text, resuming a real lesson, offline then online results, and a live account's history.
