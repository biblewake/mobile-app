---
name: Silent error fallbacks look identical to empty data
description: Falling back to a local/empty state on a fetch error, without a distinct error flag, makes real outages indistinguishable from "no data yet" — hides bugs from users and from debugging.
---

A pattern seen repeatedly in Bible Wake's data-loading code: on a Supabase fetch error, the code fell back to AsyncStorage (often empty for authenticated users) or just left default/zero values, with only a `console.warn`. This produces a UI state identical to "you have no alarms" / "no history yet" even when the real cause is a network failure, RLS misconfiguration, or auth issue — the user (and future debugging) can't tell the difference.

**Why:** `AlarmContext`'s alarm/streak fetch and `useInsightsData`'s stats fetch both had this shape. It silently converted real errors into a false "empty account" experience after login, which looked like "my data is gone."

**How to apply:** When a data-fetch effect can fail, track fetch success/failure as an explicit flag (e.g. `fetchError`) separate from "loaded but empty," and surface it in the UI (banner/retry) rather than falling back to a fallback source that itself may just be empty. Also remember `.single()` queries return a `PGRST116` error code for "no rows" — treat that as legitimate empty state, not a real error, when applying this pattern.
