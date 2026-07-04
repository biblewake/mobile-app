---
name: Single source of truth for auth state
description: Why multiple independent supabase.auth.getSession()/onAuthStateChange listeners in the same RN app cause stale or empty data on cold launch, and how to avoid it.
---

Only one place in a React Native app should call `supabase.auth.getSession()` / `supabase.auth.onAuthStateChange()` to resolve "is there a session, and who is it." Every other context/hook that needs the user identity should derive it from that single source (e.g. via a shared `useAuth()` context) rather than running its own independent auth listener.

**Why:** Each independent `getSession()`/`onAuthStateChange` listener resolves on its own timeline. On a normal cold start they usually agree quickly enough that the bug is invisible, but in edge cases — a long background period where the access token needs a network refresh, or a notification-triggered cold launch where the JS bridge isn't fully warmed — the listeners can settle on inconsistent state or resolve much later than the initial render. A dependent data-fetch effect keyed on its own local copy of `userId` can then get stuck on `null` (or stale) for the rest of the session, since nothing else triggers a retry until the app is fully restarted.

**How to apply:** When adding a new context/hook that needs to know if a user is signed in, always take the identity from the existing canonical auth context/hook (e.g. `useAuth().user`) instead of adding a new `supabase.auth.getSession()` call. Also wire `supabase.auth.startAutoRefresh()` / `stopAutoRefresh()` to `AppState` changes (per Supabase's RN guidance) in the canonical auth context, so backgrounded apps don't sit on an expired token that only gets discovered stale the next time a query runs.
