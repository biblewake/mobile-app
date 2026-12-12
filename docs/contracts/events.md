# Event dictionary contract

| | |
|---|---|
| Version | 1.4.0 |
| Status | draft |
| Owner | A1 Backend (server events, schema); A7 Analytics (pipeline and dashboards, G2) |
| Ticket | BW-G1-02 |
| Depends on | [IDs](ids.md), [reward settlement](reward-settlement.md), [streak rules](streak-rules.md), [flight and story](flight.md) |
| Types | [`artifacts/mobile/lib/contracts/events.ts`](../../artifacts/mobile/lib/contracts/events.ts) |
| Tests | [`artifacts/mobile/lib/contracts/events.test.mjs`](../../artifacts/mobile/lib/contracts/events.test.mjs) |

## Purpose

Every analytics event the rebuild may send, in one list: its name, properties, who owns it and
where it is recorded. The core loop gets **one canonical event per activity**, written where the
activity is settled, so analytics agree with XP, streaks and Insights and never double-count a retry.

## Principles

1. **Recorded at settlement, not on taps.** Activity events (alarm recital, lesson, review,
   confession, adventure) are written by the settlement functions, in the same transaction, once per
   settled session. A replay writes nothing. The client never sends "lesson completed".
2. **A small, closed list of client events.** The app may send only the ten UI events listed below,
   for things the server can't see: app opens, onboarding, alarm reliability, permissions.
   Adding one means changing this contract.
3. **No personal content (rule 7).** No names, emails, companion names, free text, verse or confession
   text, transcripts, audio, recordings or locations. Content is referred to by identifiers
   (`passage_path`) and scores are numbers. The sender rejects any property that is not in the
   dictionary (tested).
4. **Pseudonymous identity.** Mixpanel's `distinct_id` is a random `analytics_id` stored on the user,
   never the Supabase auth id. Before sign-in it is `$device:<installationId>`.
5. **Times in UTC plus the user's zone.** `occurred_at_utc` is canonical; server events also carry
   the attributed `local_date` and `time_zone` (D-009, streak rules).

## Naming

- `snake_case`, `object_action` in the past tense (`lesson_settled`, `alarm_stopped`), at most 40 characters.
- Properties are flat (no nested objects), `snake_case`, and typed as `string`, `number`, `boolean`,
  `date` (`YYYY-MM-DD`) or a closed enum.
- The only free-string properties allowed are identifiers and versions: `passage_path`,
  `unit_path`, `pathway`, `edition`, `time_zone`, `step`, `placement`, `template_id` (tested).

## Common properties

| Property | On | Type | Notes |
|---|---|---|---|
| `event_id` | all | string | Server: `uuidv5(EVENT_ID_NAMESPACE, "<activitySessionId>\|<eventName>[\|<qualifier>]")`. Client: random UUIDv4 |
| `schema_version` | all | string | `1.1.0` |
| `occurred_at_utc` | all | string | ISO instant. Server events use the corrected completion time |
| `app_version` | all | string | |
| `platform` | all | `ios` \| `android` | |
| `local_date` | server | date | The attributed local date (streak rules) |
| `time_zone` | server | string | IANA zone used for `local_date` |
| `activity_type` | server | enum | `alarm_recital` … `adventure_step` |
| `settle_delay_minutes` | server | number | Completion to settlement. Shows offline syncs |

`EVENT_ID_NAMESPACE = e8ccba61-6aa2-4466-a5f4-4f35d0be139d`. Test vectors are in `events.ts`.

## Server events (owner A1, written by settlement)

| Event | When | Key properties |
|---|---|---|
| `alarm_recital_settled` | Each settled alarm recital session, **except test rings** (never sent) | `mode`, `outcome`, `rewarded`, `not_rewarded_reason`, `xp_awarded`, `energy_awarded`, `streak_current`, `snooze_count`, `evidence_method`, `score`, `scored_offline`, `attempts`, `hints_used`, `minutes_after_scheduled`, `passage_path`, `content_version`, `edition` |
| `lesson_settled` | Each settled lesson | settled fields + `passage_path`, `content_version`, `completed`, `exercises_completed`, `exercises_total`, `hints_used`, `unaided_recall_score` |
| `review_settled` | Each settled review | settled fields + `was_scheduled`, `completed`, `passed`, `recall_score`, `hints_used` |
| `confession_settled` | Each settled confession | settled fields + `mode` (`spoken` / `silent` / `read`), `completed`. Never a score |
| `adventure_started` / `adventure_claimed` | Flight (adventure) steps | `adventure_kind`; started: `energy_spent`, `flight_class`; both: `region`, `narrative_version`, `template_id`; claimed: `minutes_after_return` |
| `story_milestone_reached` | A story milestone is claimed (once per user and milestone; flight contract) | `milestone`, `region`, `narrative_version`. Event id qualifier: the milestone |
| `journey_milestone_reached` | A Journey milestone is reached by Scripture-active days (once per user and milestone; reward settlement 1.8.0, D-031) | `milestone`, `region`, `active_days`. Event id qualifier: the milestone |
| `scripture_day_active` | The first qualifying settlement of a local day | `streak_current`, `active_days_total`. The basis for WSEU and Scripture-engagement retention |
| `streak_grace_applied` | A settlement makes a grace day bridge a gap | `grace_date`, `streak_current`. Grace days are never `scripture_day_active` |
| `streak_milestone_reached` | Streak reaches 7, 30, 100 or 365 | `streak_length` |
| `level_reached`, `growth_stage_reached` | Level or companion growth stage goes up | `level`, `growth_stage` |
| `verse_mastered`, `verse_retention_confirmed` | Unique per passage | `passage_path` |
| `unit_completed`, `pathway_completed` | Unique per unit / pathway | `unit_path`, `content_version` / `pathway` |
| `companion_named` | `set_companion_name` saves a name (adoption or rename) | `is_rename`. **Never the name** (companion contract §6.2) |
| `settlement_rejected` | A non-retryable rejection | `error` only. No request content |

"Settled fields" are `rewarded`, `not_rewarded_reason` (`none` when rewarded), `xp_awarded`,
`energy_awarded` and `streak_current`. Exact types for every property are in `events.ts`.

## Client events (the complete list)

| Event | Owner | Properties | Why the client sends it |
|---|---|---|---|
| `app_opened` | A5 | `launch` (cold / warm), `signed_in` | App-open retention |
| `onboarding_step_completed` | A5 | `step`, `step_index` | Onboarding funnel |
| `onboarding_completed` | A5 | `skipped_steps` | Activation |
| `sign_up_completed` | A5 | `method` | Account creation |
| `alarm_saved` | A3 | `change`, `alarm_type`, `schedule_type`, `mode`, `days_per_week` | Alarm setup (no alarm names) |
| `alarm_ring_shown` | A3 | `occurrence_kind`, `cold_start`, `offline`, `signed_in` | Alarm reliability: the ringing screen appeared |
| `alarm_stopped` | A3 | `occurrence_kind`, `stop_reason` (the native alarm contract's `StopReason`), `snooze_count`, `seconds_ringing`, `offline` | Alarm reliability: safe stop works (rule 2) |
| `permission_result` | A3 | `permission`, `result`, `context` | Permission funnel |
| `paywall_viewed` | A7 | `placement` | Dormant while everything is free (D-011) |
| `content_bundle_rejected` | A2 | `unit_path`, `content_version`, `edition`, `passage_path`, `reason` (`schema` / `validation` / `unit_mismatch` / `download`) | Content cache health: the content schema contract's `content_invalid` diagnostic. Identifiers only, never content text |

How the sound stopped (`alarm_stopped.stop_reason`) is separate from the Scripture outcome (`alarm_recital_settled.outcome`): the alarm stops first and the recital is rewarded, not enforced (D-003). The native `missed` event becomes outcome `missed`. A stop by slide, native UI or notification action with no recital becomes `stopped_without_recital`. A passed or declared recital becomes `recited_passed` or `declared`.

No client event reports XP, energy, streaks or completions (tested). Those come only from settlement.
Client events are sent through one wrapper (A7 replaces `lib/mixpanel.ts` in G2) that checks each
event against the dictionary and drops anything unlisted.

## Mixpanel mapping

| Mixpanel field | Value |
|---|---|
| event name | The dictionary name, unchanged |
| `distinct_id` | `users.analytics_id` (random UUIDv4, created with the user, deletable) after sign-in; `$device:<installationId>` before. `identify(analytics_id)` on sign-in merges the device history |
| `$insert_id` | `event_id`, so a retried delivery is dropped as a duplicate |
| `time` | `occurred_at_utc` in epoch milliseconds |
| properties | Flat; common properties + the event's properties. `null` for unknown values |
| People profile | **No personal properties.** The current `mpIdentify` sends `$email` and `$name`; that stops (rule 7) |

**Server events reach Mixpanel through an outbox.** Settlement inserts into `analytics_outbox` in
its transaction. A scheduled Edge Function (A7, G2) sends undelivered rows to Mixpanel's import API
with the project secret, marks them delivered and retries failures. Because `event_id` is
deterministic, re-sending is harmless.

## Definitions for reporting

- **WSEU (North Star):** distinct users with at least one `scripture_day_active` in the reporting
  period. The primary view is a rolling 7 local days; reports also show fixed Monday–Sunday weeks
  (open question 2). Track "Scripture-active on 3 or more days a week" separately.
- **Scripture-engagement D1 / D7 / D30:** cohort by the local date of the first
  `scripture_day_active`; retained if `scripture_day_active` exists on that local date + N. Only
  fully elapsed target days count.
- **Eligible alarm completion:** from `alarm_occurrences` in the database (the analytics copy is for
  dashboards): scheduled Scripture occurrences with outcome `recited_passed` or `declared`, divided by
  all scheduled Scripture occurrences. Snooze, safe stop, missed and technical failure are reported
  separately. Test rings are never included.
- **Story milestone funnel:** users with `story_milestone_reached` for `intro_claimed` → a first
  `adventure_claimed` with `adventure_kind = standard` → `olive_leaf_found` → `land_discovered` →
  `nest_established`, cohorted by the local date of `intro_claimed` and split by `narrative_version`.
  Flights never count toward WSEU: only Scripture activities do.
- **Legacy wake retention** stays computed from the old project's `wake_history` for comparison only.

## Invariants

1. One activity event per settled session; none on replay (unique `event_id`).
2. Test rings never produce `alarm_recital_settled`.
3. Every property sent is in the dictionary with the right type; nothing else is sent.
4. No forbidden property names (`FORBIDDEN_PROPERTY_NAMES`) appear anywhere in the dictionary.
5. The client sends only the listed client events.
6. Analytics never block or slow an alarm, a settlement or a screen: sending is fire-and-forget after commit.

## Error and offline behaviour

- **Client events offline:** queued on the device (bounded at 500, oldest dropped first) and sent on
  reconnect with their original `occurred_at_utc` and `event_id`.
- **Server events:** they exist as soon as the settlement commits; delivery to Mixpanel retries with
  backoff. A delivery failure never affects the settlement.
- **Settlement replays:** no new events (the outbox insert uses `on conflict (event_id) do nothing`).
- **Analytics opt-out** (if added later): client events stop and server rows are kept without delivery.

## What changes

- `lib/mixpanel.ts` and the current Title Case events are replaced in G2 (A7). Mapping, also in
  `LEGACY_EVENT_MAP`:

| Current event | Becomes |
|---|---|
| `Onboarding Started`, `Onboarding Step Completed` | `onboarding_step_completed` |
| `Sign Up Completed` | `sign_up_completed` |
| `Paywall Viewed` | `paywall_viewed` |
| `Account Screen Viewed` | dropped |
| `Subscription Started`, `Subscription Completed` | dropped while everything is free; A7 defines purchase events when premium is turned on |

**Draft SQL (not applied in G1):**

```sql
alter table public.users add column analytics_id uuid not null default gen_random_uuid() unique;

create table public.analytics_outbox (
  event_id       uuid primary key,          -- deterministic, see above
  user_id        uuid not null references public.users(id) on delete cascade,
  name           text not null,
  occurred_at    timestamptz not null,
  properties     jsonb not null check (jsonb_typeof(properties) = 'object'),
  schema_version text not null,
  created_at     timestamptz not null default now(),
  delivered_at   timestamptz,
  attempts       smallint not null default 0
);
create index analytics_outbox_undelivered on public.analytics_outbox (created_at) where delivered_at is null;

-- Server-only: no client access at all.
alter table public.analytics_outbox enable row level security;
revoke all on public.analytics_outbox from anon, authenticated;
```

## Out of scope

- Dashboards, funnels and the delivery worker (A7, G2).
- Purchase and subscription events (when premium is turned on, D-011).
- Social events (P1).
- Crash and performance monitoring.

## Open questions

| # | Question | Recommended default (provisional) |
|---|---|---|
| 1 | Mixpanel `distinct_id`: the Supabase user id (as today) or a separate `analytics_id`? | **Separate `analytics_id`.** It keeps the auth id out of a third-party tool and can be rotated or deleted on request without touching the account |
| 2 | WSEU period: rolling 7 days or fixed weeks? | **Rolling 7 local days** for the dashboard, fixed Monday–Sunday weeks for reports |
| 3 | Send test-ring diagnostics to Mixpanel? | **Only as `alarm_ring_shown` / `alarm_stopped` with `occurrence_kind: "test"`**, for reliability. Never as a settled activity |
| 4 | Is `score` (rounded to 2 decimals) acceptable under rule 7? | **Yes.** It is a number about the recital, not voice data or personal content |
| 5 | Keep sending client events when the user is signed out? | **Yes**, under the device id, so onboarding and alarm reliability are measurable before sign-up |

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.4.0 | 2026-12-12 | Additive (G3.5, D-031): the server event `journey_milestone_reached` (`milestone`, `region`, `active_days`) for the `journey_milestone` milestone kind (reward settlement 1.8.0). Emitted by the outbox since migration 027. `schema_version` stays 1.1.0. |
| 1.3.0 | 2026-12-10 | Additive (BW-G2-08): `content_bundle_rejected` gains `edition`, `passage_path` (the first failing passage, or null) and the `unit_mismatch` reason; it is the content schema's `content_invalid` diagnostic, now sent by A2's content store. Owner A5 → A2. `schema_version` stays 1.1.0. |
| 1.2.0 | 2026-12-08 | Additive, for flights (BW-G1-07): `region`, `narrative_version` and `template_id` on `adventure_started` / `adventure_claimed`, plus `flight_class` and `minutes_after_return`; the new server event `story_milestone_reached` (the milestone funnel); `template_id` added to the allowed identifiers. `schema_version` 1.1.0. |
| 1.1.0 | 2026-12-08 | Renames for the dove (D-017, BW-G1-06), no change to any event or property sent: the forbidden property `lamb_name` is now `companion_name`, and references point to the companion contract. `schema_version` stays `1.0.0`. |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-02). |
