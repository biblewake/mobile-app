# A2 lesson steps, 2026-12-13

PR #111, branch `codex/g35-lesson-steps`. Implementation 81ece4e, integrated through 44a9db1 at d7e1d59.
Muted web previews in `docs/design/g35-lessons/` show reading and multiple blanks on the
bundled WEB content. They omit credentials, so an Expo warning overlaps part of the footer.
Both stage-order and close-spelling unit tests passed.
Page 16 uses the lesson engine's stages with one presentation exception. The brief onboarding
lesson teaches the phrases by arranging them instead of progressively revealing chunks.
Practice and review scoring, hints, settlement and voice input are unchanged. A spelling accepted
as close still passes. Incorrect answers show the correction before continuing as before.

Next is the dedicated recital input (page 17). Keep the typed fallback and the existing rules
for aided versus unaided recall. The device keyboard, native back behavior and voice recording
have not been tested on hardware.
