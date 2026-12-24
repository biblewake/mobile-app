# A2 Session Results V2, 2026-12-13

PR #115, branch `codex/g35-session-results`, implementation cdca6b4.
The read-only streak check uses the signed-in user's first activity ID and
local date in user_daily_activity. Continue never waits for it. If the read
is late or unavailable, the optional streak step is skipped.

The two result sheets show settled level progress and, when supplied by
#114, only expected WEB words and their statuses from the final unaided
recital. No answer, recording, transcript or word data is sent or persisted.
The match is the mean of scored passages. Aided attempts have no score.
The summary shows syncing until settlement completes, and a clear failure
message when a request is rejected. An earlier review can settle while the
learner is still working on the next passage.

Typecheck passed. Lint had zero errors. Four result tests passed. The
parallel suite had one timing failure. The timing test passed in isolation,
then all 1,000 tests passed with three workers and Rive runtime access.
All four GitHub checks passed at cdca6b4.

No previews at the founder's request. Still to verify on device after #114
and #115 are integrated: WEB word review, level and streak steps, pending
sync across passages, large text and return to Memorize.
