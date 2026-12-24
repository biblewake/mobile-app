# Reward settlement contract

| | |
|---|---|
| Version | 1.10.0 |
| Status | draft |
| Owner | A1 Backend |
| Ticket | BW-G1-02 |
| Depends on | [IDs](ids.md), [streak rules](streak-rules.md); [flight and story](flight.md) for adventure steps |
| Types | [`artifacts/mobile/lib/contracts/reward-settlement.ts`](../../artifacts/mobile/lib/contracts/reward-settlement.ts) |
| Tests | [`artifacts/mobile/lib/contracts/reward-settlement.test.mjs`](../../artifacts/mobile/lib/contracts/reward-settlement.test.mjs): an in-memory model of the server that runs every worked example below |

## Purpose

XP, energy, streaks, milestones and Insights all come from **one place**: a settlement function on
the server, called once per finished activity. The function is idempotent, so a retried request
never pays twice. It returns the authoritative balances and streak, so the app never shows a local
guess (rule 6).

## Definitions

- **Activity:** a finished unit of Scripture practice: an alarm recital, a lesson, a scheduled review,
  a confession, or an adventure step.
- **Activity session:** one attempt at one activity, identified by a device-generated UUIDv4
  (`activitySessionId`, IDs contract). It is the idempotency key.
- **Settlement:** the server validating an activity, recording it once, applying any reward and
  returning the result.
- **Rewarded:** the settlement added XP and/or energy. **Recorded only:** the settlement stored the
  activity (for history, stats and learning progress) but added nothing, with a stated reason.
- **Qualifying for the streak:** the activity makes its local day Scripture-active (streak rules contract).
- **Local date:** the calendar date the activity counts for, in the time zone the device reported
  at completion. Fixed at first settlement and never changed.
- **Server clock / device clock:** the server's `now()` is the reference; device times are corrected
  for skew (below).

## Interface

### One function per activity type

Each is a Postgres RPC: a `SECURITY DEFINER` body in schema `private`, behind a `SECURITY INVOKER`
wrapper in `public` (the pattern from migration 010). Only signed-in users can call them, anonymous
sign-ins included. The user is always `auth.uid()`, never a field in the body.

| Activity | RPC | Request type | Base reward (provisional) | Daily cap |
|---|---|---|---|---|
| Alarm recital | `settle_alarm_recital(request jsonb)` | `AlarmRecitalRequest` | 20 XP, 20 energy | 1 rewarded / local day |
| Lesson | `settle_lesson(request jsonb)` | `LessonRequest` | 30 XP, 20 energy | 1 |
| Scheduled review | `settle_review(request jsonb)` | `ReviewRequest` | 15 XP, 15 energy | 1 |
| Confession | `settle_confession(request jsonb)` | `ConfessionRequest` | 25 XP, 20 energy | 1 |
| Adventure step (a flight) | `settle_adventure_step(request jsonb)` | `AdventureStepRequest` | none; `start` spends 60 energy (intro: free) | 1 standard adventure / local day |

Each returns `SettlementResponse` as `jsonb`. Unique bonuses, at most once per user and subject:
verse mastered (+40 XP), retention confirmed (+25 XP), pathway completed (+150 XP). The values come from the
playbook's *proposed* economy and live in a `reward_rules` config table, so they can be tuned without
an app release. The level curve uses the playbook's anchors (L2 100, L5 700, L10 3,200, L20 15,000,
L50 100,000); levels between anchors are provisional (linear, rounded down to 50).

### Request (common fields)

```ts
interface SettlementRequestBase {
  schemaVersion: "1.1.0";
  activitySessionId: ActivitySessionId;   // idempotency key, identical on every retry
  installationId: InstallationId;
  startedAtUtc: UtcInstant;
  completedAtUtc: UtcInstant;             // device clock
  deviceTimeZone: IanaTimeZone;           // at completion
  clientCreatedAtUtc: UtcInstant;         // when the body was first built
  clientSentAtUtc: UtcInstant;            // this attempt; the only field that may differ on a retry
  appVersion: string;
}
```

Per-type fields are in `reward-settlement.ts`. The alarm recital carries its occurrence
(`occurrenceId`, `alarmId`, `scheduledForUtc`, `kind`, `snoozeCount`), mode, a **required**
`outcome` and scored evidence. Evidence is scores only: **no audio and no transcript** (rule 7).

### Response

```ts
type SettlementResponse =
  | { status: "settled"; activitySessionId; replayed: boolean;
      localDate: "YYYY-MM-DD"; timeZone;
      rewarded: boolean; notRewardedReason: NotRewardedReason | null;
      award: RewardLine[];          // as first settled
      milestones: Milestone[];      // first reached by this session; empty on replay
      balances: { xpTotal; level; energy; energyCap };   // current
      streak: StreakState;                               // current
      companion: { activeDaysTotal; growthStage };       // for the companion contract
      settledAtUtc;
      serverNowUtc }                                     // 1.3.0: the server clock now
  | { status: "rejected"; activitySessionId; error: SettlementErrorCode; retryable: boolean };
```

`companion.growthStage` uses the companion contract's thresholds (0 / 7 / 30 / 90 Scripture-active days).
`milestones` includes `streak_milestone` (7, 30, 100, 365), `level_up`, `growth_stage_up`,
`verse_mastered`, `retention_confirmed`, `unit_completed`, `pathway_completed` and (1.2.0)
`story_milestone`, whose `value` is the milestone key (`intro_claimed`…). That is enough
for the companion's `activity_settled_milestone` reaction.

**Added in 1.2.0, for flights (all optional, so nothing existing changes):** `settle_adventure_step`
responses carry `adventure` (`AdventureStepResult`: the run, the story milestones and regions first
claimed by this step); a `not_eligible` rejection carries `notEligibleReason`; `start` may send
`regionKey` and `claim` may send `choiceId`. The rules are in the [flight and story contract](flight.md) §5.

**Added in 1.3.0 (additive):**
- Every settled response carries `serverNowUtc`, the server clock when the response was built. A replay gets the current time, while `settledAtUtc` stays the first settlement's.
- The read-only `get_home_state()` RPC returns `HomeState`: balances, streak, the unclaimed flight (if any) with its state by the server clock, story progress (claimed milestones, unlocked regions, completed standard flights) and `serverNowUtc`.
- **1.7.0:** `HomeState.today` is `{ localDate, wake, memorize, confess }`: whether the user has a settled activity on today's local date (`localDate` = `streak.asOfLocalDate`) that counted toward the streak (streak contract, "counts"). `wake` is an alarm recital, `memorize` a lesson or review, `confess` a confession. It reads settlement's stored decision (rewarded, or not rewarded only for `daily_cap_reached`, `already_rewarded_occurrence` or `not_scheduled_review`) and never re-derives the rules, so a lit goal ring always agrees with the streak. Home's daily goal rings read it; the client never computes "done today" itself.
- **1.4.0:** `HomeState.nextStart` is the server's own dry run of the flight start rules (flight contract §5.3) for the next flight: `{ ok: true, kind }` (the intro until it is claimed, then standard) or `{ ok: false, reason }` with the first rule that failed. The client shows it and never re-implements the rules.
- **1.5.0:** `RecitalEvidence` may carry `scoringVersion`, the scoring engine version that produced `score` (`SCORING_VERSION`, BW-G2-05). Optional; the server stores it with the request and doesn't validate evidence keys, so older bodies are unchanged. The `verse_mastered` and `retention_confirmed` bonuses are now awarded by settlement (migration 021, rules below).
- The client uses `serverNowUtc` with the flight's `returnsAtUtc` to tell "in flight" from "back" without trusting the device clock (flight contract §5.2). It can estimate the offset once per response: `serverNowUtc − device now`.

### Not-rewarded reasons and errors

| `notRewardedReason` | When |
|---|---|
| `test_alarm` | The occurrence's `kind` is `test` |
| `normal_alarm` | A non-Scripture alarm |
| `outcome_not_qualifying` | The alarm outcome is not `recited_passed` or `declared` |
| `already_rewarded_occurrence` | Another session already earned this occurrence's reward (another device, or a pass after a failed attempt that was already rewarded) |
| `outside_alarm_window` | The recital completed more than 4 h after `scheduledForUtc` |
| `outside_offline_window` | Completed more than 14 days before it reached the server |
| `daily_cap_reached` | That activity type was already rewarded on that local date |
| `not_completed` | A lesson, review or confession sent with `completed: false` |
| `not_scheduled_review` | A review that wasn't due (still qualifies for the streak) |

| `error` | Retry? | When |
|---|---|---|
| `not_authenticated` | yes, after sign-in | No session yet. The request stays queued. The app also gives itself this answer when the session is not the owner's (§ "Whose practice it is") |
| `server_error` | yes, with backoff | Anything unexpected; the transaction rolled back |
| `schema_unsupported` | no | Unknown major `schemaVersion` |
| `invalid_request`, `invalid_id` | no | Malformed body or ID |
| `unknown_content` | no | Passage path or content version doesn't exist |
| `session_conflict` | no | The session id was settled before with a different body, or by another user |
| `occurrence_mismatch` | no | A scheduled occurrence id that isn't `uuidv5(alarmId, scheduledForUtc)` |
| `future_timestamp` | no | Completion is in the future even after skew correction |
| `not_eligible` | no | Adventure: not enough energy, one already running, or claiming one that isn't running. The detail is in `notEligibleReason` (flight contract §5.3–5.4) |

## Rules

### Idempotency (a retry never pays twice)

1. The settlement row's primary key is `activity_session_id`. Settling inserts it with
   `on conflict do nothing`; a concurrent duplicate waits on the row lock and then sees it.
2. A second call with the same id and the **same body** (every field except `clientSentAtUtc`;
   compared by SHA-256 of the canonical body) returns the stored result. It has `replayed: true`,
   the original `award` and `localDate`, **current** balances and streak, and no milestones.
3. The same id with a different body, or from a different user, is `session_conflict`. Nothing is
   applied and nothing is revealed about the other settlement.
4. An alarm occurrence pays **at most once**, whatever the number of sessions or devices
   (`alarm_occurrences.rewarded`, unique per occurrence id).
5. Bonuses are unique per user, kind and subject (`reward_events` unique key). Replays can't repeat them.

### One writer, one transaction

- Each settlement runs in one transaction that first locks the user's `user_balances` row
  (`select … for update`). Settlements for one user therefore run one at a time, in any order, and
  the result does not depend on the order (tested).
- Settlement is the **only** writer of `user_balances`, `reward_events`, `user_daily_activity`,
  `streak_state`, `alarm_occurrences` and `users.time_zone`. Clients get `select` on their own rows
  and no `insert`, `update` or `delete`. This removes the current app's two racing streak writers
  (`lib/wakeHistory.ts` and `AlarmContext`) and its client-written `wake_history` and `verse_stats`.
- Non-critical side effects (analytics, notifications) go to an outbox after commit (event dictionary).

### Eligibility

- **Alarm recital:** rewarded only when `kind = "scheduled"`, `mode` is `memory` or `declare`,
  `outcome` is `recited_passed` or `declared`, it completed within 4 h of `scheduledForUtc`, it
  arrived within the offline window and the occurrence hasn't been rewarded. Declare mode earns the
  alarm reward and the streak but never mastery (open question 2).
- **Lesson, confession:** rewarded when `completed`. Confessions are never scored (design question 8):
  spoken, silent and read all count.
- **Review:** rewarded when `completed` and `wasScheduled`. An unscheduled review still qualifies
  for the streak.
- **Adventure step:** never rewards XP and never qualifies for the streak. `start` spends energy;
  `claim` settles the discovery once (A4 owns discoveries). The flight rules (one active flight,
  the intro first, story milestones claimed once, server timestamps) are in [flight.md](flight.md).
  A claim carries no XP or energy, so the offline reward window never stops it.
- **Access (D-011):** settlement never checks entitlements in Release 1. When premium is turned on,
  the access switch may limit which activities exist, but it never blocks alarm recital settlement or
  the alarm itself (rule 2).

### Mastery and retention bonuses (1.5.0)

A2's rules (`MASTERY_RULES` and `recallAttemptFromRequest` in `lib/learn/scheduler.ts`), applied by
settlement in the same transaction as the activity. Both sides run the shared cases in
`lib/learn/mastery-cases.json`.

- **A success** is a settled activity that is unaided recall of a passage, scoring 0.9 or more:
  - lesson: `completed` and `unaidedRecallScore` ≥ 0.9
  - review: `completed`, `passed` and `recallScore` ≥ 0.9
  - alarm recital: a `scheduled` occurrence in `memory` mode with outcome `recited_passed`, evidence
    `method` `speech` or `typed`, `hintsUsed` 0, `score` ≥ 0.9, and a content passage. Declare mode
    and test rings never count.
- **Success days** are the distinct local dates of successes for one user, passage and edition. A
  different edition has its own days, so a translation change never carries exact-word mastery over.
- **`verse_mastered`**: two or more success days. **`retention_confirmed`**: after the second
  success day, a later success day 14 or more days after the success day before it.
- Both depend only on the set of success days, not on the order requests arrive, so a late
  offline sync can't change the result. They are checked when a success settles; the bonus goes to
  the first settlement that meets the rule, once per user, kind and passage (any edition), with a
  milestone `{ kind, value: passagePath }`.
- A bonus is an extra `award` line (`energy` 0). `rewarded` and `notRewardedReason` still describe the
  base reward, so a capped review can still carry a mastery bonus. Replays return the original award
  and no milestones.

### Journey by Scripture-active days (1.8.0, D-031, D-033)

Journey milestones progress by **Scripture-active days**, with no energy and no timers. A
Scripture-active day is a row in `user_daily_activity`, the streak's own record, written only for
a qualifying activity (`private.settlement_qualifies`). Grace days are not activity and never count.

- **The config** is `journey_milestones`: the milestone key, its chapter (a story region), `required_days`
  for that step, `release`, `title_key`, `reward_item_id` and an optional `story_template_id`.
  Release 1 (D-033) is the Ark chapter: `signs_of_hope` after 3 days (`collectible.leaf`),
  `land_in_sight` after 7 (`collectible.white-feather`) and `place_to_rest` after 14
  (`collectible.golden-drop`). First Shore and Olive Grove are `locked_release` ("coming soon").
- **Counting is cumulative and all time.** Milestone *k* is reached when the user's active days reach
  the sum of `required_days` up to *k*. Missed days never take progress away (D-017). Days don't need
  to be consecutive, and a late offline day counts on the day it was done.
- **Awarding** happens in settlement, in the same transaction as a qualifying activity: every
  released milestone now due and not yet awarded is written to `user_journey_milestones`
  (`user_id`, `milestone` primary key, so once only) with its reward, and reported as
  `{ kind: "journey_milestone", value: <milestone> }` in `milestones`. Replays report none (rule 2).
  The reward is recorded before any screen shows it: there is no claim step. Nothing requires a
  flight, energy or the intro.
- **Reads:** `HomeState.journey` (`JourneySummary`: the next milestone with `daysDone` of
  `daysRequired` for that step) and the read-only `get_journey()` (`JOURNEY_FUNCTIONS`,
  `JourneyState`: chapters with states and milestones with progress, `reachedAtUtc` and reward).
- **Flights (D-019, superseded by D-031):** `settle_adventure_step`, `nextStart`, `activeRun`, the
  energy balance and `story_milestones` keep working unchanged until the redesigned app stops
  calling them; they are deprecated and retired in a later migration (flight contract 1.2.0).

### Weekly verse goal (1.9.0)

A person may choose to master **1, 3, 5 or 7 passages a week** (`WEEKLY_VERSE_GOALS`). It is a
preference, never a requirement: nothing is lost when a week ends short.

- **The choice** is `users.weekly_verse_goal`. Null means not chosen yet, and the client never fills
  in a default. Clients can't write the column; `set_weekly_verse_goal({ goal })` (`HOME_FUNCTIONS`)
  is the only way to change it. It returns `{ status: "saved", weeklyGoal }`, or `rejected` with
  `invalid_goal` or `not_authenticated`. Repeating a call is harmless.
- **Progress** is `HomeState.weeklyGoal`: `{ goal, masteredThisWeek, weekStart }`. `masteredThisWeek`
  counts the user's `verse_mastered` ledger rows (above) whose `local_date` falls in the current week.
  There is no second definition of mastery, so:
  - a passage of several verses counts as one;
  - a later weak recall never lowers the number;
  - relearning, retention and practice never add to it.
- **The week** runs Monday to Sunday in the user's stored time zone, around the streak's own
  `asOfLocalDate`. `weekStart` is that Monday. The number may be higher than the goal, and changing
  the goal never changes the number.
- **Late syncs:** a first mastery keeps the local date of the settlement that completed it (1.5.0).
  An activity that syncs after its week has ended counts toward the week it was done in.
- `weeklyGoal` is optional in the type. A server without migration 028 doesn't send it, and the client
  then hides the weekly goal.

### Learning history (1.6.0)

Per-passage learning progress (learning, practicing, memorized, retained, next review) is what the
Learn path, reviews and Home's goals show, so it comes from the server (rule 6). The read-only
`get_learning_history(request)` RPC (`LEARNING_FUNCTIONS`) returns the signed-in user's settled
lessons, reviews and alarm recitals of content passages, oldest first (completion time, then session
id). Each entry has exactly the fields `recallAttemptFromRequest` reads, plus `localDate`; no text.
The client rebuilds progress with `rebuildProgress()` (lib/learn/scheduler.ts), the same rules
settlement applies for the mastery bonuses.

- Pages of at most 500 entries (`limit` 1..500); `nextCursor` (opaque) until the last page.
- `security definer`, scoped to `auth.uid()`; signed-in users only; an unknown `limit` or cursor is
  `invalid_request`.
- Served by a partial index on `activity_settlements (user_id, completed_at, activity_session_id)`.
- A server-side progress table can replace the replay later behind the same RPC shape; the client
  only reads entries, so it doesn't change.

### Offline completion and clock skew

1. The app writes the request to a durable local queue when the activity **finishes**, before any
   network call. It retries with the **same body** on reconnect, sign-in or app start, with backoff.
2. The server estimates skew as `serverNow − clientSentAtUtc`. Within ±5 minutes it trusts the
   device clock; otherwise it shifts `completedAtUtc` by the skew. A corrected time still in the
   future is `future_timestamp`.
3. The **local date** is the corrected completion instant in `deviceTimeZone`. It is computed on the
   server and **never sent by the client**. Late syncs credit the day the activity was done, and the
   daily cap counts against that day.
4. Up to 14 days late (corrected time), the activity earns its reward and streak credit. Later than
   that, it is recorded only (`outside_offline_window`).
5. Work done before sign-in is queued under its session ids and settled once a session exists.

### Whose practice it is (1.10.0)

Waiting practice is only ever sent, shown and counted for the person who did it. The server counts a
request for whoever's session sends it, so this is the app's job:

- Every queue entry has an `owner`: the user id at the moment the activity finished, or null when
  nobody had signed in yet.
- **After a session expires**, new practice still belongs to the last known user, until someone signs in
  or that person signs out on purpose. The phone remembers them across restarts.
- **An entry with an owner** is sent only while that user is signed in. For anyone else it stays on the
  phone, unsent and unseen, and is sent when its owner returns. The app checks this again right before
  sending and sends with the token it checked, so a change of account during a flush can't slip through.
- **An entry without an owner** belongs to the first person who signs in. That is written down before it
  is sent, so a lost answer can't lead to it being sent again for the next person.
- "Saved, syncing", pending bodies and the check before a switch see only the current person's entries and
  those without an owner. A settlement that arrives after its owner has left is not announced.
- **Dropped:** a deleted account's entries, and a guest's when they sign out on purpose, because neither
  can come back. A guest who linked a login keeps their user id, and so their entries. A guest who switches
  to another account sends everything first.
- Entries stored before 1.10.0 have no `owner` and count as null. The storage version is still 1, so an
  older app can read the queue; it doesn't know about owners.

### What the client shows before settlement

- While a request is queued or in flight, the activity shows as **pending** (`PendingSettlement`):
  "saved, syncing" with no XP number, no streak change and no companion reaction (companion contract).
- On `settled`, the app replaces its displayed balances and streak with the response's values and
  plays reactions once, keyed by `activitySessionId`.
- On a non-retryable rejection, the app drops the request from the queue, shows nothing as earned and
  records a diagnostic (no content, no voice data).
- The alarm never waits on any of this. Stopping the alarm is local and immediate (native alarm contract).

### Insights (fixes "more than 100%")

The current view divides `count(recital_success = true)` by `count(recital_duration_seconds is not
null)`, from rows the client writes. `success` can be true without a duration, failures aren't
always stored, and test alarms are counted, so the rate can pass 100%. Under this contract:

1. Every **scheduled** occurrence is stored **once** in `alarm_occurrences`, keyed by its occurrence id,
   whatever the outcome, including failures, safe stops and missed alarms.
2. `outcome` is required and has no default.
3. Test rings are never stored in `alarm_occurrences` (their settlements are kept for diagnostics only).
4. If an occurrence is settled more than once, it keeps the highest outcome in
   `ALARM_OUTCOME_PRECEDENCE` (passed > declared > failed > stopped > normal > technical failure > missed).
5. Success rate = `count(outcome = 'recited_passed') / count(outcome in ('recited_passed', 'recited_failed'))`,
   over the same rows. The numerator is a subset of the denominator, so the rate is always between 0
   and 1, or null when there are no attempts. A check constraint and the property test enforce this.

## Worked examples

All three run as tests in `reward-settlement.test.mjs`. Times are for a user in Chicago (UTC−6 in December).

### 1. Retry

| Step | Request | Result |
|---|---|---|
| Mon 06:34 | `settle_alarm_recital`, session `S1`, occurrence for 06:30, `recited_passed` | `settled`, `rewarded`, +20 XP +20 energy, streak 1 |
| Mon 06:34:31 | The response was lost; the app resends `S1`, same body, new `clientSentAtUtc` | `settled`, `replayed: true`, same award, XP still 20, no milestones |
| (any time) | `S1` again with `hintsUsed` changed | `rejected`, `session_conflict`, not retryable |

### 2. Offline sync

| Step | Request | Result |
|---|---|---|
| Mon 06:34, no network | Recital `S2` passes; queued on the device. The app shows "pending" | nothing settled yet |
| Tue 09:00, online | `S2` sent | `localDate: "2026-12-08"` (Monday), rewarded, streak `current: 1`, `status: "at_risk"` (Tuesday not done yet) |
| Tue 09:05 | Tuesday's own alarm recital `S3` | rewarded (the cap counts per attributed day), streak 2, XP 40 |

### 3. Time-zone change

| Step | Request | Result |
|---|---|---|
| Mon 06:34 Chicago | Recital, `deviceTimeZone: "America/Chicago"` | Monday, streak 1 |
| Overnight flight; Tue 07:15 London | Lesson, `deviceTimeZone: "Europe/London"` | `localDate: "2026-12-09"`, `timeZone: "Europe/London"`; stored `users.time_zone` becomes `Europe/London`; streak 2 |
| Later, a queued activity from Monday evening syncs | | Credited to Monday; the stored zone stays London (it follows the latest completion, not the latest sync) |

Also tested: two devices settling one occurrence (paid once), settlement order not changing the
final state, test alarms counting for nothing, a forged occurrence id, the 4-hour alarm window,
the offline window, clock skew, energy cap and adventure spend, milestones reported once, and the
Insights rate staying in 0–100%.

## Invariants

1. One settlement per `activitySessionId`. Replays return the stored award and change nothing.
2. At most one reward per alarm occurrence; at most one rewarded settlement per activity type per local date.
3. Test alarms never change XP, energy, streak, Insights or milestones.
4. Client-supplied XP, level, energy, streak or local date are never trusted. The request has no such fields.
5. Balances equal the sum of the reward ledger (`reward_events`); a reconciliation query must return no rows.
6. `0 ≤ energy ≤ 60`; `xpTotal` never decreases.
7. The final balances and streak don't depend on the order settlements arrive in.
8. No voice data, transcripts or personal content in requests, settlement rows or logs.

## What changes in the database

Checked with `list_tables` (2026-12-08). Today the client writes `streaks`, `wake_history` and
`verse_stats` directly (RLS `for all` policies on the owner's rows), and `user_insight_summary` reads
`wake_history`. Under this contract:

- `streaks` → `streak_state` (derived, settlement-written) plus `user_daily_activity`.
- `wake_history` → `alarm_occurrences` (one row per scheduled occurrence) plus `activity_settlements`.
- `verse_stats` → per-passage progress, written by settlement (A2's scheduler state, G2).
- `user_insight_summary` → rebuilt on `alarm_occurrences` with the bounded rate.
- Client `insert` / `update` / `delete` on all of these is revoked.

**Draft SQL (not applied in G1):**

```sql
alter table public.users add column time_zone text;          -- IANA; written only by settlement
alter table public.users add column time_zone_since timestamptz;

create table public.activity_settlements (
  activity_session_id uuid primary key,
  user_id             uuid not null references public.users(id) on delete cascade,
  activity_type       text not null check (activity_type in ('alarm_recital','lesson','review','confession','adventure_step')),
  body_sha256         text not null,
  local_date          date not null,
  time_zone           text not null,
  completed_at        timestamptz not null,       -- corrected
  received_at         timestamptz not null default now(),
  rewarded            boolean not null,
  not_rewarded_reason text,
  response            jsonb not null,             -- award, milestones as first settled
  passage_path        text references public.content_passages(passage_path),
  content_version     integer,
  check (rewarded or not_rewarded_reason is not null)
);
create index on public.activity_settlements (user_id, local_date);

create table public.alarm_occurrences (
  occurrence_id       uuid primary key,
  user_id             uuid not null references public.users(id) on delete cascade,
  alarm_id            uuid not null,
  scheduled_for       timestamptz not null,
  outcome             text not null check (outcome in ('recited_passed','recited_failed','declared',
                        'stopped_without_recital','missed','normal_dismissed','technical_failure')),
  mode                text not null check (mode in ('memory','declare','normal')),
  snooze_count        smallint not null default 0,
  rewarded            boolean not null default false,
  first_settled_at    timestamptz not null default now(),
  check (occurrence_id = private.alarm_occurrence_id(alarm_id, scheduled_for))
);
create index on public.alarm_occurrences (user_id, scheduled_for);

create table public.user_balances (
  user_id    uuid primary key references public.users(id) on delete cascade,
  xp_total   integer not null default 0 check (xp_total >= 0),
  energy     integer not null default 0 check (energy between 0 and 60),
  updated_at timestamptz not null default now()
);

create table public.reward_events (            -- the ledger
  id                  bigint generated always as identity primary key,
  user_id             uuid not null references public.users(id) on delete cascade,
  activity_session_id uuid not null references public.activity_settlements(activity_session_id),
  source              text not null,             -- activity type or bonus kind
  subject             text not null default '',  -- passage path / pathway for bonuses
  xp                  integer not null,
  energy              integer not null,
  local_date          date not null,
  created_at          timestamptz not null default now()
);
-- One base reward per type per local day (daily cap = 1), and unique bonuses:
create unique index reward_events_daily_base on public.reward_events (user_id, source, local_date)
  where source in ('alarm_recital','lesson','review','confession');
create unique index reward_events_unique_bonus on public.reward_events (user_id, source, subject)
  where source in ('verse_mastered','retention_confirmed','pathway_completed');

create table public.reward_rules (             -- tunable without an app release
  source text primary key,
  xp     integer not null,
  energy integer not null,
  daily_cap smallint
);

create or replace view public.user_insight_summary with (security_invoker = on) as
select
  o.user_id,
  count(*) as scheduled_occurrences,
  count(*) filter (where o.outcome in ('recited_passed','recited_failed')) as recital_attempts,
  count(*) filter (where o.outcome = 'recited_passed') as recitals_passed,
  (count(*) filter (where o.outcome = 'recited_passed'))::float
    / nullif(count(*) filter (where o.outcome in ('recited_passed','recited_failed')), 0) as recital_success_rate
from public.alarm_occurrences o
where o.user_id = (select auth.uid())
group by o.user_id;

-- Read own rows only; no client writes.
alter table public.activity_settlements enable row level security;
alter table public.alarm_occurrences   enable row level security;
alter table public.user_balances       enable row level security;
alter table public.reward_events       enable row level security;
alter table public.reward_rules        enable row level security;
create policy "Read own settlements" on public.activity_settlements for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own occurrences" on public.alarm_occurrences   for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own balances"    on public.user_balances       for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own rewards"     on public.reward_events       for select to authenticated using (user_id = (select auth.uid()));
create policy "Read reward rules"    on public.reward_rules        for select to authenticated using (true);

-- RPC shape (body in private, invoker wrapper in public; one per activity type):
create function private.settle_alarm_recital(request jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$ /* G2 */ $$;
create function public.settle_alarm_recital(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.settle_alarm_recital(request) $$;
revoke all on function public.settle_alarm_recital(jsonb) from public, anon;
grant execute on function public.settle_alarm_recital(jsonb) to authenticated;
-- … the same for settle_lesson, settle_review, settle_confession, settle_adventure_step.
```

## Error and offline behaviour

The rules above cover offline completion, skew, retries and pending display. In addition:

- **Partial failure:** everything happens in one transaction. Any error rolls it back, the client
  gets `server_error` and retries the same body.
- **Concurrent devices:** the per-user row lock serializes them, and occurrence and daily uniqueness
  dedups them.
- **Account deletion:** settlement rows cascade with the user (`on delete cascade`).
- **Queue on the device:** keyed by `activitySessionId`, so the same activity can't be queued twice.
  It survives app restarts and is cleared only by a `settled` response, a non-retryable rejection, or
  its owner leaving for good (§ "Whose practice it is").

## Companion record

This section is the server side of the companion contract ([companion-rive.md](companion-rive.md) §6 and §11). The companion is a dove (D-017); the species is app configuration, not a column (companion contract, open question 10).

- **One companion per user** in `companions`, keyed by the user id. The row is created by the first
  `set_companion_name` call (adoption). A name chosen before sign-in waits on the device as `pending`
  and is written once a user session exists. No anonymous identity is assumed (companion contract changelog, IDs contract).
- **`set_companion_name(SetCompanionNameRequest)`** returns `SetCompanionNameResponse`: either the saved
  `CompanionRecord` or a `CompanionNameError` (`empty`, `too_long`, `invalid_character`). It applies
  §6.1 again on the server:
  1. NFC normalization, whitespace runs collapsed to one space, then trim.
  2. 1–64 code points.
  3. Refuse control and format characters, zero-width spaces, bidi overrides and `< > @ / :`.
  4. Require at least one letter, number or emoji.

  The 24-grapheme limit is checked on the device. The server counts code points, the unit the companion
  contract says it can count. Renaming updates `name_updated_at`. `adopted_at` never changes.
- **Growth** is written **only by settlement**: `growth_stage = max(current, stage for active_days_total)`,
  using thresholds 0 / 7 / 30 / 90 (`COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS`, checked against the
  companion contract by a test). It never goes backwards. Every settlement response carries
  `companion.growthStage` and `companion.activeDaysTotal`. A rise is reported once as a
  `growth_stage_up` milestone. `streak_milestone` and `unit_completed` are in the milestone list too.
- **Privacy:** the name is personal content. It is readable only by its owner and never appears in
  logs, analytics (the event dictionary forbids `companion_name` and `name`), URLs or the Rive file.
- **`get_companion()`** returns the record or `null`. Read-only.

**Draft SQL (not applied in G1):**

```sql
create table public.companions (
  user_id         uuid primary key references public.users(id) on delete cascade,
  name            text not null
                    check (name = normalize(name, NFC) and name = btrim(name)
                           and char_length(name) between 1 and 64),
  growth_stage    smallint not null default 0 check (growth_stage between 0 and 3),
  adopted_at      timestamptz not null default now(),
  name_updated_at timestamptz not null default now()
);

alter table public.companions enable row level security;
create policy "Read own companion" on public.companions
  for select to authenticated using (user_id = (select auth.uid()));
-- No client insert/update/delete: the name goes through set_companion_name, growth through settlement.

create function private.set_companion_name(request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  raw  text := request->>'name';
  clean text;
begin
  if uid is null then
    return jsonb_build_object('status', 'rejected', 'error', 'not_authenticated');
  end if;
  clean := btrim(regexp_replace(normalize(coalesce(raw, ''), NFC), '\s+', ' ', 'g'));
  if char_length(clean) = 0 then
    return jsonb_build_object('status', 'rejected', 'error', 'empty');
  end if;
  if char_length(clean) > 64 then
    return jsonb_build_object('status', 'rejected', 'error', 'too_long');
  end if;
  -- Refused: controls, zero-width space, bidi embeddings/overrides/isolates, BOM, and < > @ / :
  if clean ~ '[[:cntrl:]\u200B\u202A-\u202E\u2066-\u2069\uFEFF<>@/:]'
     or clean !~ '[[:alnum:]]|[←-⯿\U0001F000-\U0001FAFF]' then
    return jsonb_build_object('status', 'rejected', 'error', 'invalid_character');
  end if;
  insert into public.companions as c (user_id, name)
  values (uid, clean)
  on conflict (user_id) do update
    set name = excluded.name,
        name_updated_at = case when c.name is distinct from excluded.name then now() else c.name_updated_at end;
  return jsonb_build_object('status', 'saved', 'companion',
    (select jsonb_build_object('userId', user_id, 'name', name, 'growthStage', growth_stage,
                               'adoptedAt', adopted_at, 'nameUpdatedAt', name_updated_at)
       from public.companions where user_id = uid));
end;
$$;
-- public invoker wrapper + grant to authenticated, as for the settle_* functions.
```

## Out of scope

- The review scheduler (A2, `lib/learn/scheduler.ts`). The mastery and retention bonus rules are
  above (1.5.0).
- Adventure discoveries and timers: the [flight and story contract](flight.md) (A4 + A1); achievements and collectibles (P1).
- Analytics events (event dictionary).
- Social and shared bonuses, evening sessions (later releases).

## Open questions

| # | Question | Recommended default (provisional) |
|---|---|---|
| 1 | Reward values, caps and the level curve between anchors | The playbook's proposed values, in the `reward_rules` table; tune after real use |
| 2 | Does a Declare-mode alarm earn the alarm reward and the streak? | **Yes.** It is today's flow and real Scripture engagement (D-003), but it never counts toward mastery |
| 3 | Offline reward window | **14 days.** Long enough for travel and no-signal trips; later activity is recorded only |
| 4 | Alarm completion window | **4 hours** after the scheduled time, to cover snoozes and a slow start |
| 5 | Does a pass after a failed attempt on the same alarm earn the reward? | **Yes, once.** The occurrence keeps the best outcome and pays at most once |
| 6 | Adventure cost and limits | **60 energy** (one full bar) for a standard adventure, intro free, one running at a time. Confirmed by the flight contract (BW-G1-07) |
| 7 | Should a recital the device scored offline be trusted? | **Yes**, with `scoredOffline: true` stored for audit. Server rescoring isn't possible without audio, which we don't send (rule 7) |

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.10.0 | 2026-12-24 | Client only, no migration: waiting practice belongs to the person who did it (§ "Whose practice it is"). Requests, responses and RPCs are unchanged. |
| 1.9.0 | 2026-12-24 | Additive (V3 Wave 1): the weekly verse goal (§ "Weekly verse goal"): `HomeState.weeklyGoal` (`WeeklyGoal`, optional) and `set_weekly_verse_goal()` (`HOME_FUNCTIONS`, `WEEKLY_VERSE_GOALS`). Implemented in migration 028. Requests and `SETTLEMENT_SCHEMA_VERSION` (1.1.0) are unchanged. |
| 1.8.0 | 2026-12-12 | Additive (G3.5, D-031, D-033): Journey milestones by Scripture-active days (§ "Journey by Scripture-active days"): the `journey_milestone` milestone kind, `HomeState.journey` (`JourneySummary`) and the read-only `get_journey()` (`JOURNEY_FUNCTIONS`, `JourneyState`). Implemented in migration 026. Flights and energy are deprecated, not removed. Requests and `SETTLEMENT_SCHEMA_VERSION` (1.1.0) are unchanged. |
| 1.7.0 | 2026-12-10 | Additive (BW-G2-07): `HomeState.today` (`localDate`, `wake`, `memorize`, `confess`), today's Scripture pillars by the streak's own qualifying decision, for Home's goal rings. Implemented in migration 023 (`private.settlement_qualifies`). Requests and `SETTLEMENT_SCHEMA_VERSION` (1.1.0) are unchanged. |
| 1.6.0 | 2026-12-10 | Additive (BW-G2-08): the read-only `get_learning_history()` RPC (`LEARNING_FUNCTIONS`, `LearningHistoryRequest` / `LearningHistoryPage` / `LearningHistoryEntry`), the source of per-passage progress. Implemented in migration 022. Requests and `SETTLEMENT_SCHEMA_VERSION` (1.1.0) are unchanged. |
| 1.5.0 | 2026-12-10 | Additive (BW-G2-05): optional `RecitalEvidence.scoringVersion`. Settlement awards the `verse_mastered` and `retention_confirmed` bonuses and milestones by A2's mastery rules (§ "Mastery and retention bonuses"), with the `verse_mastered` / `verse_retention_confirmed` events. Implemented in migration 021. `SETTLEMENT_SCHEMA_VERSION` (1.1.0) is unchanged. |
| 1.4.0 | 2026-12-10 | Additive (BW-G2-06): `HomeState.nextStart`, the server's dry run of the flight start rules. Implemented in migration 020. Wording only: the draft companion-name SQL writes its invisible and bidi characters as `\uXXXX` escapes. |
| 1.3.0 | 2026-12-09 | Additive, for the flight engine (BW-G2-06): `serverNowUtc` on every `SettledResponse`, and the read-only `get_home_state()` RPC returning `HomeState` (`HOME_FUNCTIONS`). Requests and `SETTLEMENT_SCHEMA_VERSION` (1.1.0) are unchanged. Implemented in migration 019. |
| 1.2.0 | 2026-12-08 | Additive, for flights (BW-G1-07): optional `regionKey` / `choiceId` on `AdventureStepRequest`, optional `adventure` on `SettledResponse`, optional `notEligibleReason` on `RejectedResponse`, and the `story_milestone` milestone kind. `SETTLEMENT_SCHEMA_VERSION` 1.1.0 (same major, so 1.0.0 bodies are still accepted). Nothing else changes. |
| 1.1.0 | 2026-12-08 | Renames for the dove (D-017, BW-G1-06), no behaviour or wire change: `LambCompanionRecord` → `CompanionRecord`, `LambNameError` → `CompanionNameError` (imported from `companion.ts`), "Companion (lamb) record" → "Companion record". `SETTLEMENT_SCHEMA_VERSION` stays `1.0.0`; growth thresholds and energy values are unchanged and already match the addendum. |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-02). |
