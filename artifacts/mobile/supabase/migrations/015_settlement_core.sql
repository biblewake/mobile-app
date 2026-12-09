-- ──────────────────────────────────────────────────────────
-- 015 Settlement core (BW-G2-01)
--
-- Reward settlement contract 1.2.0 and streak rules contract 1.0.1, server side:
--   users.time_zone / time_zone_since      settlement-owned (clients lose write access)
--   settlement_config, reward_rules         tunable values, read-only for clients
--   activity_settlements                    one row per activity session (idempotency key)
--   alarm_occurrences                       one row per scheduled occurrence, paid at most once
--   user_balances, reward_events            balances and the ledger they always equal
--   user_daily_activity, streak_state       Scripture-active days and the derived streak cache
--   alarm_insight_summary                   Insights with the rate bounded to 0..1
--   settle_alarm_recital, settle_lesson, settle_review, settle_confession
--   get_streak, set_time_zone
--
-- settle_adventure_step comes with flights (migration 017). Additive only: the legacy
-- streaks / wake_history / verse_stats tables and user_insight_summary stay for the
-- current screens.
--
-- Security: every RPC is a SECURITY INVOKER wrapper in `public` over a SECURITY DEFINER
-- body in `private` (pattern from 010). The user is always auth.uid().
-- ──────────────────────────────────────────────────────────

-- ── users: settlement-owned time zone ────────────────────
alter table public.users
  add column time_zone text,
  add column time_zone_since timestamptz;

-- Clients keep the columns the current app writes (AuthContext: upsert of id, email,
-- display_name, avatar_url; profile updates) and lose the settlement-owned ones.
revoke insert, update on public.users from anon, authenticated;
grant insert (id, email, display_name, avatar_url, preferred_translation, bible_edition_id)
  on public.users to authenticated;
grant update (email, display_name, avatar_url, preferred_translation, bible_edition_id)
  on public.users to authenticated;

-- ── Configuration ────────────────────────────────────────
create table public.settlement_config (
  key         text primary key,
  value       jsonb not null,
  description text not null
);

insert into public.settlement_config (key, value, description) values
  ('energy_cap', '60', 'Maximum energy (reward settlement contract).'),
  ('standard_adventure_energy_cost', '60', 'Energy a standard flight costs to start; the intro flight is free.'),
  ('offline_reward_window_days', '14', 'Activities later than this (corrected completion time) are recorded only.'),
  ('clock_skew_tolerance_seconds', '300', 'Device clocks within this of the server clock are trusted as-is.'),
  ('alarm_completion_window_seconds', '14400', 'An alarm recital must complete within this long after its scheduled time.'),
  ('grace', '{"mode": "monthly_allowance", "perMonth": 1}', 'Streak grace (provisional, founder design question 9).'),
  ('streak_milestones', '[7, 30, 100, 365]', 'Streak lengths reported once as streak_milestone.'),
  ('growth_stage_min_active_days', '[0, 7, 30, 90]', 'Companion growth thresholds (companion contract).');

create table public.reward_rules (
  source    text primary key,
  xp        integer not null check (xp >= 0),
  energy    integer not null check (energy >= 0),
  daily_cap smallint check (daily_cap is null or daily_cap >= 1)
);

insert into public.reward_rules (source, xp, energy, daily_cap) values
  ('alarm_recital', 20, 20, 1),
  ('lesson', 30, 20, 1),
  ('review', 15, 15, 1),
  ('confession', 25, 20, 1),
  ('adventure_step', 0, 0, 1),
  ('verse_mastered', 40, 0, null),
  ('retention_confirmed', 25, 0, null),
  ('pathway_completed', 150, 0, null);

-- ── Settlement rows ──────────────────────────────────────
create table public.activity_settlements (
  activity_session_id uuid primary key,
  user_id             uuid not null references public.users(id) on delete cascade,
  activity_type       text not null check (activity_type in ('alarm_recital','lesson','review','confession','adventure_step')),
  installation_id     uuid not null,
  body_sha256         text not null check (body_sha256 ~ '^[0-9a-f]{64}$'),
  request             jsonb not null,             -- scores only: no audio, no transcript (rule 7)
  local_date          date not null,
  time_zone           text not null,
  completed_at        timestamptz not null,       -- corrected for clock skew
  received_at         timestamptz not null default now(),
  rewarded            boolean not null,
  not_rewarded_reason text check (not_rewarded_reason in ('test_alarm','normal_alarm','outcome_not_qualifying',
                        'daily_cap_reached','already_rewarded_occurrence','outside_alarm_window',
                        'outside_offline_window','not_completed','not_scheduled_review')),
  response            jsonb not null default '{}'::jsonb,  -- award and milestones as first settled
  passage_path        text references public.content_passages(passage_path),
  content_version     integer,
  occurrence_id       uuid,
  check (rewarded or not_rewarded_reason is not null or activity_type = 'adventure_step')
);
create index activity_settlements_user_local_date_idx on public.activity_settlements (user_id, local_date);
create index activity_settlements_passage_path_idx on public.activity_settlements (passage_path);

-- Server-side check that a scheduled occurrence id is genuine (IDs contract).
create function private.alarm_occurrence_id(alarm_id uuid, scheduled_for timestamptz)
returns uuid
language sql
immutable
strict
set search_path = ''
as $$
  select extensions.uuid_generate_v5(
    'eb40ead3-8726-463a-9aef-06a1deff547e'::uuid,
    lower(alarm_id::text) || '|' || to_char(scheduled_for at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI":00Z"')
  );
$$;

-- ALARM_OUTCOME_PRECEDENCE: lower is better.
create function private.alarm_outcome_rank(outcome text)
returns integer
language sql
immutable
strict
set search_path = ''
as $$
  select array_position(array['recited_passed','declared','recited_failed','stopped_without_recital',
                              'normal_dismissed','technical_failure','missed'], outcome);
$$;

-- One row per scheduled occurrence, whatever the outcome. Test rings are never stored here.
create table public.alarm_occurrences (
  occurrence_id       uuid primary key,
  user_id             uuid not null references public.users(id) on delete cascade,
  alarm_id            uuid not null,
  scheduled_for       timestamptz not null,
  outcome             text not null check (outcome in ('recited_passed','recited_failed','declared',
                        'stopped_without_recital','missed','normal_dismissed','technical_failure')),
  mode                text not null check (mode in ('memory','declare','normal')),
  snooze_count        smallint not null default 0 check (snooze_count >= 0),
  rewarded            boolean not null default false,
  rewarded_session_id uuid,
  first_settled_at    timestamptz not null default now(),
  last_settled_at     timestamptz not null default now(),
  check (occurrence_id = private.alarm_occurrence_id(alarm_id, scheduled_for)),
  check (rewarded = (rewarded_session_id is not null))
);
create index alarm_occurrences_user_scheduled_idx on public.alarm_occurrences (user_id, scheduled_for);

-- ── Balances and the ledger ──────────────────────────────
create table public.user_balances (
  user_id    uuid primary key references public.users(id) on delete cascade,
  xp_total   integer not null default 0 check (xp_total >= 0),
  energy     integer not null default 0 check (energy between 0 and 60),
  updated_at timestamptz not null default now()
);

create table public.reward_events (
  id                  bigint generated always as identity primary key,
  user_id             uuid not null references public.users(id) on delete cascade,
  activity_session_id uuid not null references public.activity_settlements(activity_session_id) on delete cascade,
  source              text not null check (source in ('alarm_recital','lesson','review','confession',
                        'adventure_step','verse_mastered','retention_confirmed','pathway_completed')),
  subject             text not null default '',  -- passage path / pathway for bonuses
  xp                  integer not null check (xp >= 0),
  energy              integer not null,          -- negative when spent (flight start)
  local_date          date not null,
  created_at          timestamptz not null default now()
);
create index reward_events_user_idx on public.reward_events (user_id, local_date);
create index reward_events_session_idx on public.reward_events (activity_session_id);
-- One base reward per type per local day (daily cap = 1), and unique bonuses.
create unique index reward_events_daily_base on public.reward_events (user_id, source, local_date)
  where source in ('alarm_recital','lesson','review','confession');
create unique index reward_events_unique_bonus on public.reward_events (user_id, source, subject)
  where source in ('verse_mastered','retention_confirmed','pathway_completed');

-- ── Streak ───────────────────────────────────────────────
create table public.user_daily_activity (
  user_id      uuid not null references public.users(id) on delete cascade,
  local_date   date not null,
  time_zone    text not null,          -- zone of the first qualifying activity that day
  day_start    timestamptz not null,   -- local midnight of local_date in time_zone (walk order)
  first_activity_session_id uuid not null
    references public.activity_settlements(activity_session_id) on delete cascade,
  primary key (user_id, local_date)
);
create index user_daily_activity_first_session_idx on public.user_daily_activity (first_activity_session_id);

-- Derived cache, rewritten by settlement after every change. get_streak recomputes "as of now".
create table public.streak_state (
  user_id                uuid primary key references public.users(id) on delete cascade,
  current_streak         integer not null default 0 check (current_streak >= 0),
  longest_streak         integer not null default 0 check (longest_streak >= current_streak),
  active_days_total      integer not null default 0 check (active_days_total >= 0),
  last_active_local_date date,
  state                  jsonb not null default '{}'::jsonb,  -- the StreakState last returned
  updated_at             timestamptz not null default now()
);

-- ── Insights (the bounded rate) ──────────────────────────
create view public.alarm_insight_summary with (security_invoker = on) as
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

-- ── RLS: read own rows, write nothing ────────────────────
alter table public.settlement_config    enable row level security;
alter table public.reward_rules         enable row level security;
alter table public.activity_settlements enable row level security;
alter table public.alarm_occurrences    enable row level security;
alter table public.user_balances        enable row level security;
alter table public.reward_events        enable row level security;
alter table public.user_daily_activity  enable row level security;
alter table public.streak_state         enable row level security;

create policy "Read settlement config" on public.settlement_config    for select to authenticated using (true);
create policy "Read reward rules"      on public.reward_rules         for select to authenticated using (true);
create policy "Read own settlements"   on public.activity_settlements for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own occurrences"   on public.alarm_occurrences    for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own balances"      on public.user_balances        for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own rewards"       on public.reward_events        for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own active days"   on public.user_daily_activity  for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own streak"        on public.streak_state         for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.settlement_config, public.reward_rules, public.activity_settlements,
  public.alarm_occurrences, public.user_balances, public.reward_events,
  public.user_daily_activity, public.streak_state, public.alarm_insight_summary
  from anon, authenticated;
grant select on public.settlement_config, public.reward_rules, public.activity_settlements,
  public.alarm_occurrences, public.user_balances, public.reward_events,
  public.user_daily_activity, public.streak_state, public.alarm_insight_summary
  to authenticated;

-- ── Helpers ──────────────────────────────────────────────
create function private.config(config_key text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select value from public.settlement_config where key = config_key;
$$;

-- Level curve: XP_LEVEL_ANCHORS, linear between anchors and rounded down to 50.
create function private.xp_for_level(target_level integer)
returns integer
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  anchors integer[] := array[1,0, 2,100, 3,250, 4,450, 5,700, 6,1000, 7,1400, 8,1900, 9,2500, 10,3200,
                             15,8000, 20,15000, 30,35000, 50,100000];
  i integer;
  lo_level integer; lo_xp integer; hi_level integer; hi_xp integer;
begin
  if target_level <= 1 then
    return 0;
  end if;
  for i in 2 .. array_length(anchors, 1) / 2 loop
    lo_level := anchors[2 * i - 3]; lo_xp := anchors[2 * i - 2];
    hi_level := anchors[2 * i - 1]; hi_xp := anchors[2 * i];
    if target_level <= hi_level then
      if target_level = hi_level then
        return hi_xp;
      end if;
      return (floor((lo_xp + (hi_xp - lo_xp)::numeric * (target_level - lo_level) / (hi_level - lo_level)) / 50) * 50)::integer;
    end if;
  end loop;
  return anchors[array_length(anchors, 1)];
end;
$$;

create function private.level_for_xp(xp_total integer)
returns integer
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  lvl integer := 1;
begin
  while lvl < 50 and xp_total >= private.xp_for_level(lvl + 1) loop
    lvl := lvl + 1;
  end loop;
  return lvl;
end;
$$;

create function private.growth_stage_for(active_days integer)
returns integer
language sql
stable
strict
set search_path = ''
as $$
  select greatest(0, count(*)::integer - 1)
  from jsonb_array_elements_text(private.config('growth_stage_min_active_days')) as t(min_days)
  where t.min_days::integer <= active_days;
$$;

-- The server clock. SQL tests replay the contract's worked examples at their own times by
-- setting bible_wake.test_now; that is honoured only on direct database sessions, never for
-- API requests (PostgREST connects as `authenticator`, and clients can't set settings).
create function private.server_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when session_user <> 'authenticator' and coalesce(current_setting('bible_wake.test_now', true), '') <> ''
      then current_setting('bible_wake.test_now', true)::timestamptz
    else now()
  end;
$$;

-- Lowercase, hyphenated UUID (any version), or v4 only.
create function private.is_uuid(value text, v4_only boolean default false)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value is not null and value ~ case when v4_only
    then '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    else '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' end;
$$;

-- An ISO 8601 instant (UtcInstant), or null when the text isn't one.
create function private.try_instant(value text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if value is null or value !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$' then
    return null;
  end if;
  return value::timestamptz;
exception when others then
  return null;
end;
$$;

create function private.utc_instant_text(instant timestamptz)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select to_char(instant at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

-- Rejections are raised (so the transaction's writes roll back) and turned into a
-- RejectedResponse by private.settle().
create function private.reject(code text, detail text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    message = 'settle:' || code || coalesce(':' || detail, ''),
    errcode = 'P0001';
end;
$$;

-- The user's active days, in walk order, as computeStreak input.
create function private.active_days(uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('localDate', to_char(a.local_date, 'YYYY-MM-DD'), 'timeZone', a.time_zone)
                            order by a.day_start, a.local_date), '[]'::jsonb)
  from public.user_daily_activity a
  where a.user_id = uid;
$$;

-- StreakState as of now, in the stored time zone (UTC before the first activity).
create function private.current_streak(uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select private.compute_streak(
    private.active_days(uid),
    private.server_now(),
    coalesce((select u.time_zone from public.users u where u.id = uid), 'UTC'),
    private.config('grace'));
$$;

create function private.balances_json(uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'xpTotal', coalesce(b.xp_total, 0),
    'level', private.level_for_xp(coalesce(b.xp_total, 0)),
    'energy', coalesce(b.energy, 0),
    'energyCap', (private.config('energy_cap'))::integer)
  from (select 1) as one
  left join public.user_balances b on b.user_id = uid;
$$;

-- Rewrites the streak cache from a computed StreakState.
create function private.store_streak(uid uuid, streak jsonb)
returns void
language sql
set search_path = ''
as $$
  insert into public.streak_state as s (user_id, current_streak, longest_streak, active_days_total,
                                       last_active_local_date, state, updated_at)
  values (uid, (streak ->> 'current')::integer, (streak ->> 'longest')::integer,
          (streak ->> 'activeDaysTotal')::integer, (streak ->> 'lastActiveLocalDate')::date, streak, now())
  on conflict (user_id) do update set
    current_streak         = excluded.current_streak,
    longest_streak         = greatest(s.longest_streak, excluded.longest_streak),
    active_days_total      = greatest(s.active_days_total, excluded.active_days_total),
    last_active_local_date = excluded.last_active_local_date,
    state                  = excluded.state,
    updated_at             = now();
$$;

-- ── The settlement body ──────────────────────────────────
-- Called only through private.settle(), which maps raised rejections to responses.
create function private.settle_core(activity_type text, request jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  session_id uuid;
  body_hash text;
  existing public.activity_settlements%rowtype;
  stored_tz text;
  stored_tz_since timestamptz;
  device_tz text := request ->> 'deviceTimeZone';
  tz text;
  server_now timestamptz := private.server_now();
  sent_at timestamptz;
  completed_device timestamptz;
  completed timestamptz;
  skew interval;
  tolerance interval := make_interval(secs => (private.config('clock_skew_tolerance_seconds'))::integer);
  local_day date;
  within_offline_window boolean;
  reason text;
  qualifies boolean := false;
  passage text;
  version_ref text;
  content_version integer;
  occ jsonb;
  occ_id uuid;
  occ_kind text;
  occ_scheduled timestamptz;
  occ_row public.alarm_occurrences%rowtype;
  rule public.reward_rules%rowtype;
  bal public.user_balances%rowtype;
  energy_cap integer := (private.config('energy_cap'))::integer;
  energy_gained integer;
  award jsonb := '[]'::jsonb;
  milestones jsonb := '[]'::jsonb;
  streak_before jsonb;
  streak_after jsonb;
  level_before integer;
  level_after integer;
  stage_before integer;
  stage_after integer;
  record_response jsonb;
begin
  -- 1. Who, and is the body well formed? Nothing is written before this passes.
  if uid is null then
    perform private.reject('not_authenticated');
  end if;
  if jsonb_typeof(request) <> 'object' then
    perform private.reject('invalid_request');
  end if;
  if coalesce(split_part(request ->> 'schemaVersion', '.', 1), '') <> '1' then
    perform private.reject('schema_unsupported');
  end if;
  if not private.is_uuid(request ->> 'activitySessionId', true) then
    perform private.reject('invalid_id');
  end if;
  session_id := (request ->> 'activitySessionId')::uuid;
  if request ->> 'activityType' is distinct from activity_type then
    perform private.reject('invalid_request');
  end if;
  if not private.is_uuid(request ->> 'installationId') then
    perform private.reject('invalid_id');
  end if;
  sent_at := private.try_instant(request ->> 'clientSentAtUtc');
  completed_device := private.try_instant(request ->> 'completedAtUtc');
  if sent_at is null or completed_device is null
     or private.try_instant(request ->> 'startedAtUtc') is null
     or private.try_instant(request ->> 'clientCreatedAtUtc') is null
     or jsonb_typeof(request -> 'deviceTimeZone') is distinct from 'string'
     or jsonb_typeof(request -> 'appVersion') is distinct from 'string' then
    perform private.reject('invalid_request');
  end if;

  -- Per-type fields.
  if activity_type = 'alarm_recital' then
    occ := request -> 'occurrence';
    if jsonb_typeof(occ) is distinct from 'object'
       or coalesce(request ->> 'mode', '') not in ('memory', 'declare', 'normal')
       or private.alarm_outcome_rank(coalesce(request ->> 'outcome', '')) is null
       or coalesce(occ ->> 'kind', '') not in ('scheduled', 'test')
       or jsonb_typeof(occ -> 'snoozeCount') is distinct from 'number'
       or (occ ->> 'snoozeCount')::numeric < 0
       or jsonb_typeof(request -> 'evidence') is distinct from 'object'
       or (jsonb_typeof(request -> 'scripture') not in ('object', 'null')) then
      perform private.reject('invalid_request');
    end if;
    if not private.is_uuid(occ ->> 'occurrenceId') or not private.is_uuid(occ ->> 'alarmId') then
      perform private.reject('invalid_id');
    end if;
    occ_id := (occ ->> 'occurrenceId')::uuid;
    occ_kind := occ ->> 'kind';
    if occ_kind = 'scheduled' then
      if coalesce(occ ->> 'scheduledForUtc', '') !~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:00Z$' then
        perform private.reject('occurrence_mismatch');
      end if;
      occ_scheduled := private.try_instant(occ ->> 'scheduledForUtc');
      if occ_scheduled is null
         or private.alarm_occurrence_id((occ ->> 'alarmId')::uuid, occ_scheduled) <> occ_id then
        perform private.reject('occurrence_mismatch');
      end if;
    end if;
    passage := request #>> '{scripture,passagePath}';
    version_ref := request #>> '{scripture,contentVersionRef}';
  else
    if jsonb_typeof(request -> 'completed') is distinct from 'boolean' then
      perform private.reject('invalid_request');
    end if;
    if activity_type = 'review'
       and (jsonb_typeof(request -> 'wasScheduled') is distinct from 'boolean'
            or jsonb_typeof(request -> 'passed') is distinct from 'boolean') then
      perform private.reject('invalid_request');
    end if;
    if activity_type = 'confession' and coalesce(request ->> 'mode', '') not in ('spoken', 'silent', 'read') then
      perform private.reject('invalid_request');
    end if;
    passage := request ->> 'passagePath';
    version_ref := request ->> 'contentVersionRef';
    if passage is null or version_ref is null then
      perform private.reject('invalid_request');
    end if;
  end if;

  -- Content must exist: the passage, its unit version, and the passage inside that unit.
  if passage is not null or version_ref is not null then
    if passage is null or version_ref is null
       or version_ref !~ '^[a-z0-9]+(-[a-z0-9]+)*/unit-[0-9]{2}@[1-9][0-9]*$'
       or split_part(passage, '/', 1) || '/' || split_part(passage, '/', 2) <> split_part(version_ref, '@', 1)
       or not exists (select 1 from public.content_passages p where p.passage_path = passage)
       or not exists (select 1 from public.content_unit_versions v
                      where v.pathway_slug = split_part(version_ref, '/', 1)
                        and v.unit_slug = split_part(split_part(version_ref, '@', 1), '/', 2)
                        and v.version = split_part(version_ref, '@', 2)::integer) then
      perform private.reject('unknown_content');
    end if;
    content_version := split_part(version_ref, '@', 2)::integer;
  end if;

  -- 2. One writer per user: create and lock the balance row.
  insert into public.users (id) values (uid) on conflict (id) do nothing;
  insert into public.user_balances (user_id) values (uid) on conflict (user_id) do nothing;
  select * into bal from public.user_balances where user_id = uid for update;
  select u.time_zone, u.time_zone_since into stored_tz, stored_tz_since from public.users u where u.id = uid;

  -- 3. Idempotency: the session id decides.
  body_hash := encode(sha256(convert_to((request - 'clientSentAtUtc')::text, 'UTF8')), 'hex');
  select * into existing from public.activity_settlements where activity_session_id = session_id;
  if found then
    if existing.user_id <> uid or existing.body_sha256 <> body_hash then
      perform private.reject('session_conflict');
    end if;
    streak_after := private.current_streak(uid);
    return existing.response || jsonb_build_object(
      'replayed', true,
      'milestones', '[]'::jsonb,
      'balances', private.balances_json(uid),
      'streak', streak_after,
      'companion', jsonb_build_object(
        'activeDaysTotal', (streak_after ->> 'activeDaysTotal')::integer,
        'growthStage', private.growth_stage_for((streak_after ->> 'activeDaysTotal')::integer)));
  end if;

  -- 4. Clock skew, attribution and the offline window.
  skew := server_now - sent_at;
  if abs(extract(epoch from skew)) <= extract(epoch from tolerance) then
    skew := interval '0';
  end if;
  completed := completed_device + skew;
  if completed > server_now + tolerance then
    perform private.reject('future_timestamp');
  end if;
  tz := case
    when private.is_valid_time_zone(device_tz) then device_tz
    when stored_tz is not null then stored_tz
    else 'UTC' end;
  local_day := private.local_date_of(least(completed, server_now), tz);
  within_offline_window := server_now - completed <= make_interval(days => (private.config('offline_reward_window_days'))::integer);

  -- 5. Eligibility (before any write, so a rejection here leaves nothing behind).
  if activity_type = 'alarm_recital' then
    select * into occ_row from public.alarm_occurrences where occurrence_id = occ_id for update;
    if found and occ_row.user_id <> uid then
      perform private.reject('session_conflict');
    end if;
    if occ_kind = 'test' then
      reason := 'test_alarm';
    elsif request ->> 'mode' = 'normal' then
      reason := 'normal_alarm';
    elsif request ->> 'outcome' not in ('recited_passed', 'declared') then
      reason := 'outcome_not_qualifying';
    elsif not within_offline_window then
      reason := 'outside_offline_window';
    elsif completed - occ_scheduled > make_interval(secs => (private.config('alarm_completion_window_seconds'))::integer) then
      reason := 'outside_alarm_window';
    else
      qualifies := true;
      if occ_row.rewarded then
        reason := 'already_rewarded_occurrence';
      end if;
    end if;
  elsif not (request ->> 'completed')::boolean then
    reason := 'not_completed';
  elsif activity_type = 'review' and not (request ->> 'wasScheduled')::boolean then
    qualifies := within_offline_window;
    reason := case when within_offline_window then 'not_scheduled_review' else 'outside_offline_window' end;
  elsif not within_offline_window then
    reason := 'outside_offline_window';
  else
    qualifies := true;
  end if;

  select * into rule from public.reward_rules r where r.source = activity_type;
  if reason is null and rule.daily_cap is not null
     and (select count(*) from public.reward_events e
          where e.user_id = uid and e.source = activity_type and e.local_date = local_day) >= rule.daily_cap then
    reason := 'daily_cap_reached';
  end if;

  -- The stored zone follows the device, by completion time (a late sync never moves it back).
  if tz = device_tz and (stored_tz_since is null or completed >= stored_tz_since) then
    update public.users set time_zone = tz, time_zone_since = completed where id = uid;
  end if;

  streak_before := private.current_streak(uid);
  level_before := private.level_for_xp(bal.xp_total);
  stage_before := private.growth_stage_for((streak_before ->> 'activeDaysTotal')::integer);

  -- 6. Record and apply, in one transaction.
  insert into public.activity_settlements (activity_session_id, user_id, activity_type, installation_id, body_sha256,
    request, local_date, time_zone, completed_at, rewarded, not_rewarded_reason, passage_path, content_version, occurrence_id)
  values (session_id, uid, activity_type, (request ->> 'installationId')::uuid, body_hash,
    request, local_day, tz, completed, reason is null, reason, passage, content_version,
    case when activity_type = 'alarm_recital' then occ_id end)
  on conflict (activity_session_id) do nothing;
  if not found then
    -- Settled concurrently under another user's lock: never reveal or reuse it.
    perform private.reject('session_conflict');
  end if;

  if activity_type = 'alarm_recital' and occ_kind = 'scheduled' then
    insert into public.alarm_occurrences as o (occurrence_id, user_id, alarm_id, scheduled_for, outcome, mode, snooze_count)
    values (occ_id, uid, (occ ->> 'alarmId')::uuid, occ_scheduled, request ->> 'outcome', request ->> 'mode',
            (occ ->> 'snoozeCount')::integer)
    on conflict (occurrence_id) do update set
      outcome = case when private.alarm_outcome_rank(excluded.outcome) < private.alarm_outcome_rank(o.outcome)
                     then excluded.outcome else o.outcome end,
      mode = case when private.alarm_outcome_rank(excluded.outcome) < private.alarm_outcome_rank(o.outcome)
                  then excluded.mode else o.mode end,
      snooze_count = greatest(o.snooze_count, excluded.snooze_count),
      last_settled_at = now();
  end if;

  if reason is null then
    energy_gained := least(rule.energy, energy_cap - bal.energy);
    insert into public.reward_events (user_id, activity_session_id, source, xp, energy, local_date)
    values (uid, session_id, activity_type, rule.xp, energy_gained, local_day);
    update public.user_balances
      set xp_total = xp_total + rule.xp, energy = energy + energy_gained, updated_at = now()
      where user_id = uid
      returning * into bal;
    award := jsonb_build_array(jsonb_build_object('source', activity_type, 'xp', rule.xp, 'energy', energy_gained));
    if activity_type = 'alarm_recital' then
      update public.alarm_occurrences set rewarded = true, rewarded_session_id = session_id
      where occurrence_id = occ_id;
    end if;
  end if;

  if qualifies then
    insert into public.user_daily_activity (user_id, local_date, time_zone, day_start, first_activity_session_id)
    values (uid, local_day, tz, private.start_of_local_day(local_day, tz), session_id)
    on conflict (user_id, local_date) do nothing;
  end if;

  -- 7. Streak, milestones (first reached by this session only) and the response.
  streak_after := private.current_streak(uid);
  perform private.store_streak(uid, streak_after);
  level_after := private.level_for_xp(bal.xp_total);
  stage_after := private.growth_stage_for((streak_after ->> 'activeDaysTotal')::integer);

  if (streak_after ->> 'current')::integer > (streak_before ->> 'current')::integer
     and private.config('streak_milestones') @> to_jsonb((streak_after ->> 'current')::integer) then
    milestones := milestones || jsonb_build_object('kind', 'streak_milestone', 'value', (streak_after ->> 'current')::integer);
  end if;
  if level_after > level_before then
    milestones := milestones || jsonb_build_object('kind', 'level_up', 'value', level_after);
  end if;
  if stage_after > stage_before then
    milestones := milestones || jsonb_build_object('kind', 'growth_stage_up', 'value', stage_after);
  end if;

  record_response := jsonb_build_object(
    'status', 'settled',
    'activitySessionId', session_id,
    'replayed', false,
    'localDate', to_char(local_day, 'YYYY-MM-DD'),
    'timeZone', tz,
    'rewarded', reason is null and jsonb_array_length(award) > 0,
    'notRewardedReason', reason,
    'award', award,
    'milestones', milestones,
    'settledAtUtc', private.utc_instant_text(server_now));
  update public.activity_settlements set response = record_response where activity_session_id = session_id;

  return record_response || jsonb_build_object(
    'balances', private.balances_json(uid),
    'streak', streak_after,
    'companion', jsonb_build_object(
      'activeDaysTotal', (streak_after ->> 'activeDaysTotal')::integer,
      'growthStage', stage_after));
end;
$$;

-- Entry point: runs the body and turns raised rejections (and any unexpected error) into a
-- RejectedResponse. The exception handler rolls back everything the body wrote.
create function private.settle(activity_type text, request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code text;
  detail text;
  response jsonb;
begin
  return private.settle_core(activity_type, request);
exception when others then
  if sqlerrm like 'settle:%' then
    code := split_part(sqlerrm, ':', 2);
    detail := nullif(split_part(sqlerrm, ':', 3), '');
  else
    raise warning 'settle_% failed: % (%)', activity_type, sqlstate, sqlerrm;
    code := 'server_error';
  end if;
  response := jsonb_build_object(
    'status', 'rejected',
    'activitySessionId', case when jsonb_typeof(request) = 'object' then request ->> 'activitySessionId' end,
    'error', code,
    'retryable', code in ('not_authenticated', 'server_error'));
  if detail is not null then
    response := response || jsonb_build_object('notEligibleReason', detail);
  end if;
  return response;
end;
$$;

create function private.get_streak()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return private.current_streak(auth.uid());
end;
$$;

-- SetTimeZoneRequest { timeZone, observedAtUtc } -> StreakState. Moves the stored zone only
-- when the observation is newer than the zone's current time_zone_since.
create function private.set_time_zone(request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tz text := request ->> 'timeZone';
  observed timestamptz := least(private.try_instant(request ->> 'observedAtUtc'), private.server_now());
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  insert into public.users (id) values (uid) on conflict (id) do nothing;
  if private.is_valid_time_zone(tz) and observed is not null then
    update public.users
      set time_zone = tz, time_zone_since = observed
      where id = uid and (time_zone_since is null or observed >= time_zone_since);
  end if;
  return private.current_streak(uid);
end;
$$;

-- ── Public wrappers (SECURITY INVOKER) ───────────────────
create function public.settle_alarm_recital(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.settle('alarm_recital', request) $$;
create function public.settle_lesson(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.settle('lesson', request) $$;
create function public.settle_review(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.settle('review', request) $$;
create function public.settle_confession(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.settle('confession', request) $$;
create function public.get_streak() returns jsonb
  language sql security invoker set search_path = '' as $$ select private.get_streak() $$;
create function public.set_time_zone(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.set_time_zone(request) $$;

-- ── Execute grants ───────────────────────────────────────
-- Helpers: nobody but the definer bodies (owned by postgres) calls them.
revoke all on function private.alarm_occurrence_id(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.alarm_outcome_rank(text) from public, anon, authenticated;
revoke all on function private.config(text) from public, anon, authenticated;
revoke all on function private.server_now() from public, anon, authenticated;
revoke all on function private.xp_for_level(integer) from public, anon, authenticated;
revoke all on function private.level_for_xp(integer) from public, anon, authenticated;
revoke all on function private.growth_stage_for(integer) from public, anon, authenticated;
revoke all on function private.is_uuid(text, boolean) from public, anon, authenticated;
revoke all on function private.try_instant(text) from public, anon, authenticated;
revoke all on function private.utc_instant_text(timestamptz) from public, anon, authenticated;
revoke all on function private.reject(text, text) from public, anon, authenticated;
revoke all on function private.active_days(uuid) from public, anon, authenticated;
revoke all on function private.current_streak(uuid) from public, anon, authenticated;
revoke all on function private.balances_json(uuid) from public, anon, authenticated;
revoke all on function private.store_streak(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.settle_core(text, jsonb) from public, anon, authenticated;

-- Definer entry points: callable by signed-in users (anonymous sign-ins included) through
-- the public wrappers; anon cannot.
revoke all on function private.settle(text, jsonb) from public, anon;
revoke all on function private.get_streak() from public, anon;
revoke all on function private.set_time_zone(jsonb) from public, anon;
grant execute on function private.settle(text, jsonb) to authenticated;
grant execute on function private.get_streak() to authenticated;
grant execute on function private.set_time_zone(jsonb) to authenticated;

revoke all on function public.settle_alarm_recital(jsonb) from public, anon;
revoke all on function public.settle_lesson(jsonb) from public, anon;
revoke all on function public.settle_review(jsonb) from public, anon;
revoke all on function public.settle_confession(jsonb) from public, anon;
revoke all on function public.get_streak() from public, anon;
revoke all on function public.set_time_zone(jsonb) from public, anon;
grant execute on function public.settle_alarm_recital(jsonb) to authenticated;
grant execute on function public.settle_lesson(jsonb) to authenticated;
grant execute on function public.settle_review(jsonb) to authenticated;
grant execute on function public.settle_confession(jsonb) to authenticated;
grant execute on function public.get_streak() to authenticated;
grant execute on function public.set_time_zone(jsonb) to authenticated;
