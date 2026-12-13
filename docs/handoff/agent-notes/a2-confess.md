# A2 Confess, 2026-12-13

PR #110, `codex/g35-confess`. Implementation 4010fa8, main merged at dfb63eb.
This follow-up tracks pending outcomes throughout the session so earlier
items settled during later practice are included in the final summary.

The plan assumed get_learning_history would include confessions. Its contract
doesn't, so the tab reads only local dates and passage IDs from the current
user's completed confession settlements under RLS. Each passage counts once
per day across all modes. No microphone, scoring or local reward calculation.
Direct links still open one passage. The tab can add up to two more distinct
passages from the same bundle to the existing route for daily practice.

Four focused tests passed and all four CI checks passed at dfb63eb. Recheck
the current head. Muted [tab](../../design/g35-confess/confess.png) and
[reading](../../design/g35-confess/confession.png) evidence at 512 x 952
uses the signed-out app with no Supabase credentials. Expo's red warning
obscures the bottom controls in these development screenshots.

Next verify signed-in resume, mixed-mode completion, switching accounts,
offline queue replay and large type on-device. No live user or DB changes.
