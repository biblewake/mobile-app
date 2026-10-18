# Devotional wake-up check rollout

## Supabase setup before shipping

1. In the existing Supabase project's SQL Editor, apply any not-yet-applied migrations
   `artifacts/mobile/supabase/migrations/005_alarm_wake_up_check_types.sql`,
   `006_math_wakeup_difficulty.sql`, `007_wake_up_check_history.sql`, and then
   `008_remove_legacy_follow_up.sql`.
   Do not rerun the initial schema on an existing database.
2. Deploy the new Edge Function from this repository, linked to the same Supabase
   project as the mobile build:

   ```sh
   supabase functions deploy verify-devotional-photo --no-verify-jwt
   ```

   The GitHub deployment workflow also deploys it on a push to `main`, using the
   existing Supabase repository secrets. The function reuses the existing
   Supabase `OPENAI_API_KEY`. No new provider key or photo bucket is needed.
   `--no-verify-jwt` disables only the gateway's legacy JWT verifier: the handler
   itself validates the bearer session against Supabase Auth before any OpenAI
   call, including for Supabase anonymous-auth users. A public anon key alone
   cannot invoke verification.
3. Ship a new native build. Image resizing uses `expo-image-manipulator`; an
   existing development/TestFlight binary may not contain this native module.
   Do not distribute this change as a JS-only update to an incompatible binary.

## Behavior and privacy

- Only Bible Verse alarms run the selected checks, in the user's saved order.
  Typing, one Math problem, and an accepted Devotional photo lead to Bible Verse.
  Normal alarms keep their existing main-alarm flow.
- The legacy ten-minute follow-up is retired. Apply migration
  `008_remove_legacy_follow_up.sql` after 007: it disables old flags and removes
  only legacy-derived Typing backfills, preserving explicit immediate missions,
  mission order, main schedules, and historical wake events. The unused column
  remains for compatibility; all new app writes set it to false.
- The updated app cancels queued iOS/Expo follow-ups and ignores stale links.
  Android removes retired native entries at module initialization and reboot,
  and suppresses stale deliveries. These native changes require a new build.
  Users must install and open the updated build; deploying a Supabase function
  alone cannot cancel alarms already queued on their devices.
- Devotional checks whether a photo appears to show an open Bible or visible
  scripture. It does not transcribe text or compare a specific passage.
- Camera images are resized to at most 1280 pixels on the longest edge and
  recompressed as JPEG. Temporary original/processed camera files are deleted
  after processing, retake, or leaving the screen. Nothing is saved to a gallery,
  database, or Storage bucket. The image is transmitted to OpenAI for inference;
  provider retention policies still apply. The request uses `store: false`.
- The function enforces a 4 MiB image limit, a bounded multipart body, supported
  MIME types and image signatures, authentication, provider timeouts, and strict
  decision parsing. Rate protection is best-effort per function instance
  (8 attempts per user per minute), not a global quota.
- Rejected images offer Retake. Network/provider errors offer Retry verification
  on the same photo or Retake. Neither state advances the mission.
- No session means verification is unavailable; the app never manufactures an
  offline acceptance or silently signs the user into a different account.
- Mission progress is local, scoped by account/alarm/day, expires after six hours,
  validates the exact ordered configuration, and is cleared on final dismissal.
  No photo is included in the progress record. An interrupted unfinished check
  must be completed again. A test run does not reuse real alarm progress.
- Check-completion metadata is saved with wake history; local-only guests get a
  bounded local check history. Verse streak and verse-of-day behavior is unchanged.
- The alarm stays active throughout the selected wake-up checks. The existing
  Bible Verse recording handoff still pauses the alarm while recording; it is
  not changed by the Devotional flow. Native audio behavior needs device testing.

## Verification diagnostics and camera recovery

- The Supabase client and photo transport resolve the same validated HTTPS
  project URL and public API key. Expo-public variables remain canonical; the
  existing non-Expo fallbacks are shared, not independently reconstructed.
- Session and saved-photo preflight each have a 10-second limit. Upload and
  response parsing share a 45-second limit, including when an underlying API
  ignores cancellation. Retry/retake/unmount discard late results.
- Missing/expired sessions do not upload. Supabase anonymous-auth sessions use
  the same bearer authentication as signed-in sessions. Local-only guests
  without an Auth session cannot verify; the app does not silently create a new
  identity or accept a photo offline.
- Errors distinguish configuration, session, local file, upload, response,
  gateway, and handler failures. Unavailable results expose a copyable stage,
  reason, HTTP status, known gateway code, and safe request ID when available.
  Sanitized console diagnostics also include the resolved project hostname and
  an execution ID if Supabase returns one. They never include credentials,
  exception text, image content, or local file paths.
- Front/back changes mount a keyed camera view with a new lifecycle ID.
  Only that instance can signal readiness or mount errors. Flipping/capture
  are locked synchronously, front flash stays off, and a 12-second readiness
  deadline or capture failure offers Restart camera.
- Retry verification retains the processed JPEG. Retake discards it and mounts
  a fresh camera. Continue is only shown for an explicit accepted response;
  cleanup occurs when the parent actually advances/unmounts, so a failed
  progress save does not discard the preview. Late native capture/resize
  results are deleted after cancellation.

### Observed endpoint check and remaining native verification

A no-session POST on 2026-10-18 targeted the configured and locally linked
project `cmaysraaclfvofiynctl.supabase.co`, function `verify-devotional-photo`.
It returned HTTP 401 with the handler's `status: unauthorized` response and
both a Supabase request ID and a Deno execution ID. Thus this request reached
the deployed handler rather than being rejected by the legacy JWT gateway.
The repository's deployment command already uses `--no-verify-jwt`; handler
authentication remains intact. No deployment or gateway settings were changed.

This check does **not** reproduce the reported native upload, establish the
original upload root cause, prove an OpenAI call, or inspect the function's
dashboard invocation log. No authenticated device session/photo, attached
iOS/Android device, or Supabase management access is available in this workspace.
Do not label a mocked test or production JavaScript bundle as native validation.

Before release, use supported SDK 57 iOS and Android builds to:

1. Compare the sanitized logged hostname/function with the intended deployed
   project. Confirm the build actually contains the expected public config.
2. Capture an open Bible in an eligible guest session and a signed-in session;
   match the returned request/execution IDs to the function invocation logs.
   Confirm an explicit accepted result is required for Continue.
3. Repeatedly flip front/back and capture after readiness; exercise mount
   failure/restart, retake, offline retry on the same photo, and session expiry.
4. Confirm the alarm rings during Devotional, Continue advances to the next
   selected check or Bible Verse, and the established recording pause still works.
5. For a failure, record only the displayed diagnostic fields and build/platform.
   Gateway rejection without a Deno execution ID is not itself proof of a
   handler invocation or provider call.

## Checks

```sh
pnpm --filter @workspace/mobile typecheck
pnpm --filter @workspace/mobile test
pnpm --filter @workspace/mobile test:migrations
node --test supabase/functions/verify-devotional-photo/handler.test.mjs
```

The migration regression check starts a temporary socket-only PostgreSQL
instance under `/tmp` and removes it afterward. It does not use Supabase,
Replit databases, or connection secrets.

Before release, test an open Bible, unrelated book, unrelated object, dark/blurred
photo, revoked camera permission, offline retry, session expiry, mission
reordering/edit/reload, interruption recovery, and final dismissal on iOS and
Android. Automated provider tests use injected responses; they do not replace
live-photo calibration.
