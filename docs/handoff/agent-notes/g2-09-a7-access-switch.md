# A7 / BW-G2-09 hand-over (2026-12-10)

- #68 (merged): outbox sender matches failed_records by `$insert_id`, `insert_id` or `index`; rejected records parked at attempts=14, never re-sent. Redeploy `analytics-outbox-sender` to jxyevrzlzyekmbqyiloq.
- #70 (open, mergeable, no CI checks on repo): access switch. `lib/access.ts` ACCESS_MODE="all_free"; `resolveAppAccess`, `isBillingActive`, `hasFullAccess`. Legacy `resolveAccessDestination` moved in as premium mode; accessGate.ts keeps RevenueCat readiness helpers only. RevenueCat, trial calls, review grant, Settings upsell dormant. `lib/access.test.mjs`: 13 tests (exhaustive both modes, alarm import-graph walk with negative control).
- Founder secrets for the sender: `MIXPANEL_PROJECT_SECRET` (required), `ANALYTICS_SENDER_TOKEN` (required, also the Vault secret `analytics_sender_token` for the schedule); optional `MIXPANEL_PROJECT_ID`, `MIXPANEL_API_HOST`.

## Round 2 (2026-12-10)
- #70 merged. #72 merged and migration 024_analytics_outbox_schedule APPLIED to jxyevrzlzyekmbqyiloq (pg_cron + pg_net; job `analytics-outbox-sender` every minute; first run 08:30 UTC succeeded as a no-op, 0 queued requests; security advisor clean).
- #74 open, CI green: sign_up_completed (anonymous from finish.ts; apple/google from SignInSheet only for new accounts) and permission_result (onboarding, context onboarding).
- #76 open, CI green: deleted components/onboarding/finalSteps.tsx and components/PaywallBottom.tsx; navigation contract 1.4.1 (text only). Kept freeAccess.ts / remotePaywall.ts / app/paywall.tsx: still imported by the dormant premium mode.
- #74 and #76 merged. #77 merged: deleted components/onboarding/PhoneDemoVideo.tsx and assets/videos/bible-wake-phone.mp4 (2.8 MB, no other user).
- Left for later: the `expo-video` dependency and its app.json plugin are now unused by JS; removing them is a native change (needs a dev build, A0 batches). The rest of components/onboarding/ legacy is unimported except by androidRegressions.test.mjs source checks.
- BW-G2-09 is DONE (A0, 2026-12-10). Still on the founder: set `MIXPANEL_PROJECT_SECRET` and `ANALYTICS_SENDER_TOKEN` (Edge Function secrets) and the same token in Vault as `analytics_sender_token`; the cron job starts sending once it is set.

## Earlier "still open" list (now handled above)
- Migration 023: pg_cron + pg_net job every minute calling the sender; no-op while Vault `analytics_sender_token` is missing; own PR; apply after merge.
- A5 asked A7 to add `sign_up_completed` (finish.ts anonymous moment; SignInSheet new user only) and `permission_result` events via the #65 wrapper.
- Dormant premium code still present: lib/freeAccess.ts, lib/remotePaywall.ts, app/paywall.tsx, onboarding `Paywall` in components/onboarding/finalSteps.tsx (unused). Contract comment in lib/contracts/navigation.ts:500 still names accessGate.
