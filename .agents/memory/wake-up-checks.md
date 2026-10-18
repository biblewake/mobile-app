---
name: Wake-up checks and Bible Verse
description: Product rule for optional challenges preceding the core Bible Verse alarm challenge.
---

Optional wake-up checks (Typing, Math, and Devotional) supplement Bible Verse alarms; they do not replace the required Bible Verse challenge. The alarm must continue sounding through each check and the verse flow until final dismissal. Devotional photo verification checks whether an image appears to show an open Bible or visible scripture, without matching a specific passage. Object Hunt is excluded. Existing normal alarms remain unchanged.

**Why:** The user wants the Bible Verse recital/declaration to remain the main dismissal mission, with extra checks as preparation before it, and the alarm to keep ringing through the challenge flow. Object Hunt was removed from the requested options. The user confirmed Devotional verification does not need to match a specific scripture passage.

**How to apply:** Offer optional wake-up checks only for Bible Verse alarms, run selected checks first, keep alarm playback active during them and the Bible Verse flow, and stop it only on final dismissal. For Devotional, verify visible Bible/scripture imagery only; do not compare exact text.

Legacy ten-minute follow-ups must remain separate from immediate wake-up checks and survive migrations and unrelated alarm edits. Do not infer an immediate Typing selection from legacy-backfilled data alone.

**Why:** Earlier schema backfills copied the legacy follow-up flag into a Typing array. Treating that array as explicit user intent would silently replace an existing scheduled follow-up.

**How to apply:** Preserve the follow-up flag independently and record explicit user intent for immediate checks. Ambiguous historical data should retain legacy behavior until the user deliberately selects immediate checks.
