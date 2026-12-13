# A5 Home V2, 2026-12-13

Draft PR #107 on `codex/g35-home-v2` continues Claude checkpoint 48abb45.
Implementation 9907ebc plus main merge e600e18 includes Journey #106.
The same change as this note scopes the companion label to the active account
and identifies a normal alarm without calling it a Scripture alarm. Failed
alarm reads show retry and suppress the empty state and creation shortcut.

Home uses the server's local date for week dots, configured goal pillars and
server-settled progress. The alarm tile uses device time and includes next-week
repeats. No changes to alarm scheduling, the database or contracts.

All four CI checks passed at e600e18. Recheck CI on the current head before merge.
Device visuals and account switching remain unverified. Next compare the Ark
scene and scroll clearance with frame 29:3 on a small phone and at large text.
Keep any web preview muted and never navigate to a ringing or test alarm.
