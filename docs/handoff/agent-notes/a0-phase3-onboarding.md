# Phase 3 onboarding, 2026-12-14

Draft PR #120. A0 integrated the welcome, practice and alarm chapters on `codex/onboarding-completion` through 5b3dab7, then added guest upgrade resume. The source branches are snapshots only. Use the combined branch for review. No migration, external provider activation or native changes.

Start with a fresh install or separate test device and EXPO_PUBLIC_DEV_GATES=on. Preserve existing alarm data. Verify 01 to 09, skip to 18, go back, resume on relaunch and confirm the personalized answers remain local. Repeat with both practice activities, then skip each separately. Confirm only server receipts advance progress. Never preview ringing or test alarms on web.

On hardware check denial, settings return, interrupted scheduling, no duplicate on retry, no credit for test alarms and a working stop while offline. Check voice, typed fallback, email verification across a restart, guest identity retention, returning account preservation and recovery links. Use a backup alarm. Independent alarm review led to account and exact-ID recovery guards, a permission recheck and a wait before repeating tests. Review fixes follow 8aa9b9a. Collect muted evidence before merge. Founder confirmation of email linking and recovery configuration remains open. No device or live email verification yet.

## Native Google sign-in

PR #120 now uses the native Google SDK only for redesigned onboarding. The supplied public Web and iOS OAuth client IDs are in app.config.js. Install a new development build for native testing. See [the setup and device checks](../../dev/NATIVE_GOOGLE_SIGN_IN.md). No provider credentials or native build were created.
