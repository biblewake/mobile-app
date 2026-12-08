# Streak rules contract

| | |
|---|---|
| Version | 1.0.1 |
| Status | draft |
| Owner | A1 Backend |
| Ticket | BW-G1-02 |
| Depends on | [Reward settlement](reward-settlement.md) |
| Types and reference implementation | [`artifacts/mobile/lib/contracts/streak-rules.ts`](../../artifacts/mobile/lib/contracts/streak-rules.ts) |
| Tests | [`artifacts/mobile/lib/contracts/streak-rules.test.mjs`](../../artifacts/mobile/lib/contracts/streak-rules.test.mjs) |

## Purpose

Bible Wake has **one Scripture streak** (playbook: confirmed). This contract fixes what keeps it
alive, how days are counted across time zones and daylight saving, who writes it, and how grace
works. It fixes two bugs in the current app: two writers racing to update the streak, and streak
days computed as UTC dates.

## Definitions

- **Local date:** a calendar date in the user's time zone, `YYYY-MM-DD`. Times are stored as UTC
  instants plus a time zone (D-009); dates are always derived on the server.
- **Scripture-active day:** a local date with at least one qualifying, settled activity. One row in
  `user_daily_activity` per user and local date, holding the time zone of its first qualifying activity.
- **Current streak:** the number of Scripture-active days in the current unbroken run.
- **Longest streak**, **active days total:** kept separately. They never decrease.
- **Grace day:** a missed day bridged by an allowance. It keeps the run unbroken but is **not** a
  Scripture-active day and doesn't add to the count.
- **Stored time zone:** `users.time_zone`, the IANA zone of the user's most recent completed activity.
  Server jobs use it (end-of-day "at risk" state, notification timing).

## What keeps a streak alive

| Counts (qualifying) | Doesn't count |
|---|---|
| Scheduled alarm recital with outcome `recited_passed` or `declared` | Test alarms (`kind: "test"`) |
| Completed lesson | Normal (non-Scripture) alarms, safe stops without a recital, failed recitals |
| Completed review (scheduled or not) | Adventures, reward claims, app opens, browsing, decoration |
| Completed confession (spoken, silent or read) | Activities that arrive after the 14-day offline window |

Daily reward caps don't affect qualification: a second lesson earns no XP, but it still counts as
practice. Only one row per local date is kept either way.

## Rules

### 1. One writer

The **settlement functions are the only writer** of `user_daily_activity`, `streak_state` and
`users.time_zone`. Clients can only read them (`select` on own rows; no insert, update or delete).
Each settlement locks the user's balance row first, so settlements for one user never run at the same
time. The current app's two writers (`lib/wakeHistory.ts` → `streaks`, and `AlarmContext`'s
AsyncStorage streak) are removed in G2. A read-only `get_streak()` RPC returns the same
`StreakState` for Home without writing anything.

### 2. Local day, never UTC

- The local date of an activity is its corrected completion instant in the `deviceTimeZone` from
  the settlement request, computed on the server (`localDateOf`). The client never sends a date.
- `new Date().toISOString().split("T")[0]` (a UTC date) is banned for streaks and stats. An
  activity at 23:30 in Los Angeles counts for that day, not for the next UTC day (tested).
- A day's attribution is fixed at first settlement and never re-attributed.

### 3. Time zone stored on the server and updated from the device

- Every settlement request carries `deviceTimeZone`. If the activity's completion time is later than
  the stored zone's `time_zone_since`, the stored zone becomes the device's zone. A late sync of an
  older activity doesn't move it back.
- The app also sends its zone when it comes to the foreground after a zone change, through the
  same rule (the settlement-owned `set_time_zone` RPC, `SetTimeZoneRequest` → `StreakState`), so "at risk" and
  notification timing are right before the next activity.

### 4. Counting days: calendar arithmetic, travel-safe and DST-safe

The streak is **derived**: the server walks the user's active days in time order (by the instant
each local day began) and applies one rule between each day and the previous one:

> The run continues unless **at least one whole local calendar day, in the time zone of the later
> day, lies entirely between the end of the earlier day and the start of the later day.**

- **Same time zone:** this is plain calendar arithmetic. The next date continues the run and
  skipping a date breaks it. 23- and 25-hour DST days change nothing (tested on the US spring-forward
  and fall-back dates).
- **Travel east across the date line** (Monday in Los Angeles, landing Wednesday in Tokyo): no whole
  Tokyo day passed after Monday ended in LA, so the run continues (tested).
- **Travel west** (a date repeats): each distinct local date counts once (tested).
- **Small zone changes** (Chicago → London) behave like ordinary consecutive days (tested).
- Because the walk is deterministic, a late offline sync just inserts the day and re-runs it. A gap
  that gets filled closes again (tested). The result doesn't depend on arrival order (tested).

### 5. Status "as of now"

`StreakState.status`, computed for the current instant in the stored time zone:

| Status | Meaning | `current` shows |
|---|---|---|
| `none` | No active days yet | 0 |
| `active_today` | Today is already Scripture-active | the run |
| `at_risk` | Yesterday was active, today not yet | the run |
| `grace_pending` | One day was missed and a grace day is available to bridge it if the user practises today | the run |
| `broken` | A gap that can't be bridged | 0 (longest and total kept) |

### 6. Grace (provisional, pending founder design question 9)

- Default, from the playbook's proposal: **one grace day per local calendar month**, applied
  automatically to bridge a **single** missed day. A gap of two or more days is never bridged.
- A grace day isn't a Scripture-active day: it doesn't add to `current`, `activeDaysTotal` or companion
  growth. Analytics report it separately (event dictionary).
- Grace is part of the deterministic walk, so a late sync that fills the gap gives the grace back.
- Config: `GraceConfig { mode: "none" | "monthly_allowance"; perMonth }`. The founder's alternatives
  ("a rest day earned by practice", "a weekly Sabbath allowance") would be new modes, with no change
  to the rest of the contract.
- No paid streak protection, ever (playbook).

### 7. Milestones

A settlement whose new `current` reaches 7, 30, 100 or 365 reports a `streak_milestone`, once. A
replay doesn't repeat it.

## Interface

```ts
interface ActiveDay { localDate: "YYYY-MM-DD"; timeZone: IanaTimeZone }
interface StreakState {
  current: number; longest: number; activeDaysTotal: number;
  lastActiveLocalDate: string | null;
  status: "none" | "active_today" | "at_risk" | "grace_pending" | "broken";
  graceAvailable: number; asOfLocalDate: string;
}
interface GraceConfig { mode: "none" | "monthly_allowance"; perMonth: number }

// RPCs (besides the settlement functions, which return StreakState in every response):
get_streak(): StreakState                                  // read-only
set_time_zone(SetTimeZoneRequest { timeZone, observedAtUtc }): StreakState

// Reference implementation (for tests and the SQL port; app code never uses it to show a streak):
localDateOf(instant, timeZone): LocalDate
startOfLocalDay(date, timeZone): epochMs
missedDaysBetween(prev: ActiveDay, next: ActiveDay): number
computeStreak(days, asOf: { instant, timeZone }, grace?): StreakState
```

The server's SQL must produce the same `StreakState` as `computeStreak` for every case in the test
file. G2 adds a test that runs both on the same fixtures.

## Invariants

1. Exactly one writer: the settlement functions.
2. One `user_daily_activity` row per user and local date; attribution never changes.
3. Local dates are derived on the server from a UTC instant and an IANA zone, never from UTC dates.
4. `longest ≥ current`; `longest` and `activeDaysTotal` never decrease.
5. The same set of active days gives the same streak, whatever order they arrived in.
6. DST transitions never break or double-count a streak; crossing the date line never breaks one.
7. Test alarms, normal alarms, adventures and app opens never make a day active.
8. Missed days never remove verses, progress, companion growth or anything earned (playbook).

## Error and offline behaviour

- **Offline:** the app never computes a streak locally. It shows the last streak the server
  returned, and activities waiting to sync show as pending (reward settlement contract). After sync
  the server's value replaces it.
- **Invalid time zone** in a request: the server falls back to the stored zone, then `UTC`, and
  records a diagnostic. The request is not rejected, so a bad zone never loses an activity.
- **Device clock wrong:** skew correction happens before the local date is derived (reward settlement contract).

## What changes in the database

`public.streaks` (`current_streak`, `longest_streak`, `last_wake_date date`) is written by the client
under a `for all` RLS policy, with `last_wake_date` computed as a UTC date. It is replaced by:

**Draft SQL (not applied in G1):**

```sql
create table public.user_daily_activity (
  user_id      uuid not null references public.users(id) on delete cascade,
  local_date   date not null,
  time_zone    text not null,                 -- IANA zone of the first qualifying activity that day
  day_start    timestamptz not null,          -- local midnight of local_date in time_zone (walk order)
  first_activity_session_id uuid not null references public.activity_settlements(activity_session_id),
  primary key (user_id, local_date)
);

-- Derived cache, rebuilt by the settlement function after every change.
create table public.streak_state (
  user_id               uuid primary key references public.users(id) on delete cascade,
  current_streak        integer not null default 0 check (current_streak >= 0),
  longest_streak        integer not null default 0 check (longest_streak >= current_streak),
  active_days_total     integer not null default 0 check (active_days_total >= 0),
  last_active_local_date date,
  grace_days_used       jsonb not null default '{}'::jsonb,   -- {"2026-12": 1}
  updated_at            timestamptz not null default now()
);

alter table public.user_daily_activity enable row level security;
alter table public.streak_state        enable row level security;
create policy "Read own active days" on public.user_daily_activity for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own streak"      on public.streak_state        for select to authenticated using (user_id = (select auth.uid()));

-- Local date on the server, never a UTC date:
--   (completed_at at time zone time_zone)::date
-- e.g. ('2026-12-09 07:30:00+00'::timestamptz at time zone 'America/Los_Angeles')::date = '2026-12-08'

-- The old client-written table goes away once nothing reads it:
drop policy "Users can manage own streak" on public.streaks;
```

## Out of scope

- Friend streaks and group streaks (P1, and they never affect the individual streak).
- Achievements beyond streak milestones.
- Streak UI and copy (A5), notifications for "at risk" (later).

## Open questions

| # | Question | Recommended default (provisional) |
|---|---|---|
| 1 | Grace policy (founder design question 9) | **One grace day per local month, single missed day only**, as the playbook proposes. Config-driven, so changing it is a data change |
| 2 | Which time zone attributes the local date: the device's at completion, or the stored one? | **The device's at completion.** It is the day the user experienced. The stored zone is for server-side jobs |
| 3 | Does an unscheduled review count for the streak? | **Yes.** It is real practice; it just earns no review XP |
| 4 | Do completed confessions count? | **Yes**, spoken, silent or read, matching the playbook's qualifying list |

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.1 | 2026-12-08 | Wording only, for the dove (D-017, BW-G1-06): references to the lamb contract now point to the companion contract. No rule changes. |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-02). |
