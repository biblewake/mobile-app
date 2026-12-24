# Scripture library, 2026-12-13

PR #113 on codex/g35-scripture-library follows #109 with #112 integrated at db8563c. The library opens from Memorize when the current account has loaded history. An empty library returns to the path. The app uses the release WEB edition and server learning history for introduced passages, due and retained filters, recall evidence and the alarm prefill for each Unit 1 passage. No passage text or scoring is generated.

The alarm shortcut requires #112. It opens a new alarm with the seeded passage path. Practice opens the existing lesson. No unreviewed context or add flow. Read aloud does not record or settle an activity.

Four library tests cover ordering, search, progress, overdue and recall evidence. The local browser preview was blocked. Before final visual sign-off verify the empty, populated, stale and detail screens, the alarm prefill and switching accounts on a device.

Review pages 18 and 19 can open My Scriptures through /memorize?library=1. The focused tab consumes the request after loading and only opens for the current account with known progress. Verify tab reuse and back navigation on device.
