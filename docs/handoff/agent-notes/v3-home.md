# V3 Home, weekly goal and onboarding: hand-over (2026-12-24)

| PR | What | State |
|---|---|---|
| #126 | Weekly goal on the server: migration 028, settlement 1.9.0 | merged, 028 applied |
| #131 | Home V3, H01 to H08 | merged |
| #136 | Weekly goal and Daily routine screens (B03, B04, B06), goal card on Home | merged |
| #144, #152 | Onboarding V2, parts A and B: intro, practice, alarm | merged |
| #153 | Home suggests practice from every branch | merged |
| #154 | Onboarding V2, part C: commitment, preparing, account | merged |
| #155 | Deletes the old onboarding (navigation 4.0.0) | merged |
| #156 | Guests save their progress, or sign in, from Settings | merged |
| #157 | Waiting practice belongs to the person who did it (settlement 1.10.0) | merged |
| `claude/offline-sign-out` | Signing out always removes the session, online or offline | open |

## How Home decides
`planHome()` in `lib/home/homeV3.ts` is pure: input in, title, primary card, rows, tracker and bottom card out.
`features/home/HomeToday.tsx` puts it into words, `app/(tabs)/index.tsx` gathers the data. `/dev/home?state=h01`..`h08`
draws every state with sample data.

## How onboarding works
One route, `/onboarding`. `features/onboarding/Onboarding.tsx` hosts the steps: intro, practice (10 to 17), alarm
(18 to 24), commitment (25), preparing (26), account (27). `usePrepare.ts` saves the alarm once, under an id kept
before it is scheduled. `lib/onboarding/accountLink.ts` links a guest and never switches accounts silently.
Founder's setup and phone checks: `docs/dev/ACCOUNT_SIGN_IN_SETUP.md`. Gallery: `/dev/onboarding?page=10`..`27`; don't
press its account buttons, "Send code" is real.

## Accounts from Settings
`app/me/settings/index.tsx` shows `AccountStep` with `place="settings"`, outside the part keyed by user, so a switch
doesn't close its own screen. `accountOffer()` decides the row. Before any switch, `sendPending()` sends all waiting
practice; if any is left, or the queue can't be read, the guest stays. Signed-out people skip that check: without a
session nothing can be sent. Practice without an owner goes to the account they open; an earlier person's stays theirs.
Owners: `features/settlement/person.ts` (who), `queue.ts` (what they see and send), `transport.ts` (last check).

## Signing out
`endSession()` in `lib/supabase.ts` is the only way to sign out; never call `supabase.auth.signOut()` directly. The
library keeps the session when the server can't be reached, so `lib/auth/leavingFetch.ts` answers it at once and tells
the server separately. `lib/auth/signOut.test.mjs` runs the installed library; its first test shows the library's own
behaviour, so if that one fails after an upgrade, the wrapper may no longer be needed.

## Open
- A guest whose session is lost gets a new user id, so practice still waiting for the old one is never sent. It stays on
  the phone, unseen.
- Signing out offline removes the session from the phone but can't end it on the server: that would mean keeping the
  login to try later. Unused, it stays valid there until the project's own session limits end it.
- The test alarm in `features/onboarding/useAlarmSetup.ts` is no longer reached by any screen. Left for the Alarms owner.
- `lib/flight/homeFlight.ts` stays: `supabase/tests/loop-integration.mjs` uses it. The app doesn't.
- Texts under `home.v2`, `story` and `keepsake` look unused and can go in a separate clean-up.
- A guest who is offline can't save the alarm on the preparing screen; it offers to retry or go on without.
- Nothing sends a `missed` alarm outcome to the server, so "Missed today" never shows for a slept-through alarm.
- The daily routine is stored on the device only.

## Not verified
Real account data, Apple, Google or email linking, a device, large system text, a screen reader.

## Preview on a busy machine
Metro can fail with "Failed to start watch mode" and serve a blank page. Start it with `CI=1` (no file watching).
