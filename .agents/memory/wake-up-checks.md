---
name: Wake-up checks and Bible Verse
description: Product rule for optional challenges preceding the core Bible Verse alarm challenge.
---

Optional wake-up checks (Typing, Math, and Devotional) supplement Bible Verse alarms; they do not replace the required Bible Verse challenge. The alarm continues sounding during wake-up checks, but must pause for verse recording. Recording starts automatically on entry for both Declare and Memorize, shows “Recording — alarm paused” and Done, then proceeds to verification. Devotional photo verification checks whether an image appears to show an open Bible or visible scripture, without matching a specific passage. Object Hunt is excluded. Existing normal alarms remain unchanged.

**Why:** The user wants the Bible Verse recital/declaration to remain the main dismissal mission, with extra checks as preparation before it, and the alarm to keep ringing through the challenge flow. Object Hunt was removed from the requested options. The user confirmed Devotional verification does not need to match a specific scripture passage.

**How to apply:** Offer optional wake-up checks only for Bible Verse alarms and run selected checks first with playback active. Preserve the established automatic verse-recording flow and pause alarm audio during recording; do not extend continuous check playback into recording. For Devotional, verify visible Bible/scripture imagery only; do not compare exact text.

**Why the recording exception matters:** The user explicitly corrected the continuous-playback interpretation: recital functionality should remain unchanged, apart from Declare's white background, black border/text, and the requested larger verse text. Do not redesign that flow when changing wake-up checks.

The user wants the legacy ten-minute follow-up completely removed. Keep only the new immediate wake-up checks. Do not infer an immediate Typing selection from legacy-backfilled data alone.

**Why:** The user explicitly changed the earlier preservation rule and asked to remove the legacy follow-up. Earlier schema backfills copied that flag into a Typing array, which is not proof of an intentional immediate check.

**How to apply:** Never schedule a separate follow-up. Keep deliberately selected immediate checks and their order; discard legacy-only settings rather than converting them into an immediate Typing requirement.

Typing feedback must replace the visual character at the corresponding target position, not show the user's input in a separate area. Keep the rest of the page and challenge progression unchanged.

**Why:** The user explicitly requested inline, exact character-by-character validation with fixed text positioning. Earlier word-level matching and normalized completion do not meet that interaction.

**How to apply:** Preserve exact case, spaces, and punctuation when validating; do not reintroduce lowercase/trim-based acceptance. A wrong character belongs in its expected slot and must not move the remaining target text.
