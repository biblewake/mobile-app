---
name: Auth sign-out must clear state synchronously
description: Clearing session/user only via async onAuthStateChange after signOut() creates a window where stale session data lets a login gate slip through.
---

When a `signOut()`/logout action flips a navigation-gating flag (e.g. `onboardingComplete=false`) synchronously but relies on an async listener (`onAuthStateChange`) to null out `session`/`user` later, there is a window where the gate has already redirected but downstream screens still see the old truthy `session`. Any mount-time effect that checks "is there a session?" to auto-skip a login/account screen can fire during that window and skip login entirely.

**Why:** Bible Wake's `signOut()` set `onboardingComplete=false` before `await supabase.auth.signOut()`, but `session`/`user` were only nulled by the `onAuthStateChange` callback that fires after that await resolves. The router redirected to onboarding immediately, but the account screen's `useEffect` (`session && !session.user?.is_anonymous`) could still see the stale session object and call `onContinue()`, skipping straight past login.

**How to apply:** When adding/reviewing a sign-out flow, clear all auth-derived state (`session`, `user`, profile, etc.) synchronously in the same state-setting batch as any gating flags, before awaiting the actual provider sign-out call. Don't rely solely on the async auth-state-change listener to clear stale references that a mount effect might read first.
