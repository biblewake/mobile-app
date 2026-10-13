# Seven-day free access rollout

Run `migrations/004_free_access_trials.sql` against the app's existing Supabase
project when releasing the app update. Do not run it early: the migration grants
every existing account seven days from the time it runs, not from their next
login. Deploy the migration before making the updated app available.

The migration adds a protected, account-specific trial record and an authenticated
RPC. New accounts create their one-time seven-day period when onboarding finishes.
Repeat sign-in, restore, reinstallation, and signup-completion retries do not reset
an existing record.

The app uses these dates for free access and delays RevenueCat subscription
checks until the period ends. Paid entitlements still unlock the app after expiry.
No subscription products, prices, or store introductory offers are changed.

Before release, verify against a staging Supabase project and native store builds:
- New signup reaches Home without a paywall or subscription lookup.
- A migrated unpaid account receives the same end date on a second device.
- A staged expired account reaches the hard paywall, including through deep links.
- Purchase and Restore Purchases unlock Home only with an active `premium` entitlement.
- Offline access uses only a previously verified account-specific date; an
  unknown date shows a connection retry screen, not a new free period.

To stage expiry, change only the test account's trial dates using a trusted
administrator connection. Client accounts cannot update those dates.
