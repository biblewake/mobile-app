# A5 Home V2, 2026-12-13

Draft PR #107 on `codex/g35-home-v2` continues Claude checkpoint 48abb45.
Implementation 9907ebc plus main merge e600e18 includes Journey #106.
The same change as this note scopes the companion label to the active account
and identifies a normal alarm without calling it a Scripture alarm. Failed
alarm reads show retry and suppress the empty state and creation shortcut.

Home uses the server's local date for week dots, configured goal pillars and
server-settled progress. The alarm tile uses device time and includes next-week
repeats. No changes to alarm scheduling, the database or contracts.

All four CI checks passed at 6a07979. Recheck CI on the current head before merge.
Muted [web layout evidence](../../design/g35-home-v2/home-demo.png) at 512 x 844
uses a temporary gallery with example inputs, preloaded content, a simulated
morning safe area and no tab bar. The red developer warning reflects the
intentional absence of Supabase credentials in the offline gallery. No live
accounts or real alarms were used. The temporary route was removed.
Device visuals and account switching remain unverified. Next compare the Ark
scene and scroll clearance with frame 29:3 on a small phone and at large text.
Keep any web preview muted and never navigate to a ringing or test alarm.
