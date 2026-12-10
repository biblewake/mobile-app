-- ──────────────────────────────────────────────────────────
-- 017 Analytics outbox (BW-G2-01)
--
-- Event dictionary 1.2.0, server side:
--   users.analytics_id      Mixpanel's distinct_id: random, never the auth id (principle 4)
--   analytics_outbox        server events, written in the settlement transaction; delivered to
--                           Mixpanel later by A7's sender (BW-G2-09). No client access at all.
--
-- Events are emitted by triggers on the rows settlement already writes, so the settlement
-- bodies stay as they are:
--   activity_settlements (response written)   <activity>_settled, adventure_started/claimed,
--                                               streak_milestone_reached, level_reached,
--                                               growth_stage_reached, story_milestone_reached
--   user_daily_activity (insert)               scripture_day_active, streak_grace_applied
--   companions (adopted or renamed)            companion_named (never the name)
--   private.settle (non-retryable rejection)   settlement_rejected (error code only)
-- A replay writes no rows, so it emits nothing; event ids are deterministic
-- (uuidv5(EVENT_ID_NAMESPACE, "<activitySessionId>|<eventName>[|<qualifier>]")) and the
-- insert is `on conflict do nothing`. Every trigger catches its own errors: analytics never
-- fails or slows a settlement (invariant 6). Properties are exactly the dictionary's; values
-- the server can't know (platform) are null.
-- ──────────────────────────────────────────────────────────

-- ── Identity ─────────────────────────────────────────────
alter table public.users
  add column analytics_id uuid not null default gen_random_uuid() unique;
-- Readable by its owner through the existing users policy (the app calls identify(analytics_id));
-- not in the client column grants, so never writable by clients.

-- ── Outbox ───────────────────────────────────────────────
create table public.analytics_outbox (
  event_id       uuid primary key,
  user_id        uuid not null references public.users(id) on delete cascade,
  name           text not null check (name ~ '^[a-z]+(_[a-z]+)*$' and length(name) <= 40),
  occurred_at    timestamptz not null,
  properties     jsonb not null check (jsonb_typeof(properties) = 'object'),
  schema_version text not null,
  created_at     timestamptz not null default now(),
  delivered_at   timestamptz,
  attempts       smallint not null default 0 check (attempts >= 0)
);
create index analytics_outbox_undelivered on public.analytics_outbox (created_at) where delivered_at is null;
create index analytics_outbox_user_idx on public.analytics_outbox (user_id);

alter table public.analytics_outbox enable row level security;
revoke all on public.analytics_outbox from anon, authenticated;

-- ── Helpers ──────────────────────────────────────────────
create function private.event_id(id_name text)
returns uuid
language sql
immutable
strict
set search_path = ''
as $$
  select extensions.uuid_generate_v5('e8ccba61-6aa2-4466-a5f4-4f35d0be139d'::uuid, id_name);
$$;

-- Typed reads of client-supplied JSON: null unless the value has the right type.
create function private.json_number(value jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end;
$$;

create function private.json_boolean(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'boolean' then (value #>> '{}')::boolean end;
$$;

-- Inserts one event once: the common properties, then the event's own.
create function private.emit(uid uuid, event_name text, id_name text, occurred timestamptz, props jsonb)
returns void
language sql
set search_path = ''
as $$
  insert into public.analytics_outbox (event_id, user_id, name, occurred_at, properties, schema_version)
  values (private.event_id(id_name), uid, event_name, occurred,
          jsonb_build_object('event_id', private.event_id(id_name), 'schema_version', '1.1.0',
                             'occurred_at_utc', private.utc_instant_text(occurred))
          || props,
          '1.1.0')
  on conflict (event_id) do nothing;
$$;

-- app_version and platform, plus the server-common properties of a settlement.
create function private.settlement_event_base(s public.activity_settlements)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'app_version', s.request ->> 'appVersion',
    'platform', null,
    'local_date', to_char(s.local_date, 'YYYY-MM-DD'),
    'time_zone', s.time_zone,
    'activity_type', s.activity_type,
    'settle_delay_minutes', greatest(0, round(extract(epoch from s.received_at - s.completed_at) / 60)));
$$;

-- ── Settlement events ────────────────────────────────────
create function private.outbox_on_settlement()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base jsonb := private.settlement_event_base(new);
  r jsonb := new.request;
  resp jsonb := new.response;
  sid text := new.activity_session_id::text;
  streak_current integer;
  award_xp integer;
  award_energy integer;
  settled jsonb;
  content jsonb;
  run public.adventure_runs%rowtype;
  m jsonb;
begin
  streak_current := (private.current_streak(new.user_id) ->> 'current')::integer;
  award_xp := coalesce((select sum((a ->> 'xp')::integer) from jsonb_array_elements(resp -> 'award') a), 0);
  award_energy := coalesce((select sum((a ->> 'energy')::integer) from jsonb_array_elements(resp -> 'award') a), 0);
  settled := jsonb_build_object(
    'rewarded', new.rewarded,
    'not_rewarded_reason', coalesce(new.not_rewarded_reason, 'none'),
    'xp_awarded', award_xp,
    'energy_awarded', greatest(award_energy, 0),
    'streak_current', streak_current);
  content := jsonb_build_object('passage_path', new.passage_path, 'content_version', new.content_version);

  if new.activity_type = 'alarm_recital' then
    -- Test rings never produce an event (invariant 2).
    if r #>> '{occurrence,kind}' = 'scheduled' then
      perform private.emit(new.user_id, 'alarm_recital_settled', sid || '|alarm_recital_settled', new.completed_at,
        base || settled || content || jsonb_build_object(
          'mode', r ->> 'mode',
          'outcome', r ->> 'outcome',
          'snooze_count', private.json_number(r #> '{occurrence,snoozeCount}'),
          'evidence_method', r #>> '{evidence,method}',
          'score', round(private.json_number(r #> '{evidence,score}'), 2),
          'scored_offline', private.json_boolean(r #> '{evidence,scoredOffline}'),
          'attempts', private.json_number(r #> '{evidence,attempts}'),
          'hints_used', private.json_number(r #> '{evidence,hintsUsed}'),
          'minutes_after_scheduled',
            round(extract(epoch from new.completed_at - (r #>> '{occurrence,scheduledForUtc}')::timestamptz) / 60),
          'edition', r #>> '{scripture,edition}'));
    end if;
  elsif new.activity_type = 'lesson' then
    perform private.emit(new.user_id, 'lesson_settled', sid || '|lesson_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'completed', private.json_boolean(r -> 'completed'),
        'exercises_completed', private.json_number(r -> 'exercisesCompleted'),
        'exercises_total', private.json_number(r -> 'exercisesTotal'),
        'hints_used', private.json_number(r -> 'hintsUsed'),
        'unaided_recall_score', round(private.json_number(r -> 'unaidedRecallScore'), 2)));
  elsif new.activity_type = 'review' then
    perform private.emit(new.user_id, 'review_settled', sid || '|review_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'was_scheduled', private.json_boolean(r -> 'wasScheduled'),
        'completed', private.json_boolean(r -> 'completed'),
        'passed', private.json_boolean(r -> 'passed'),
        'recall_score', round(private.json_number(r -> 'recallScore'), 2),
        'hints_used', private.json_number(r -> 'hintsUsed')));
  elsif new.activity_type = 'confession' then
    -- Confessions are never scored (design question 8).
    perform private.emit(new.user_id, 'confession_settled', sid || '|confession_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'mode', r ->> 'mode',
        'completed', private.json_boolean(r -> 'completed')));
  elsif new.activity_type = 'adventure_step' then
    select * into run from public.adventure_runs a
      where a.start_session_id = new.activity_session_id or a.claim_session_id = new.activity_session_id;
    if run.adventure_run_id is not null then
      if run.start_session_id = new.activity_session_id then
        perform private.emit(new.user_id, 'adventure_started', sid || '|adventure_started', new.completed_at,
          base || jsonb_build_object(
            'adventure_kind', run.kind, 'energy_spent', greatest(-award_energy, 0), 'flight_class', run.flight_class,
            'region', run.region_key, 'narrative_version', run.narrative_version, 'template_id', run.template_id));
      else
        perform private.emit(new.user_id, 'adventure_claimed', sid || '|adventure_claimed', new.completed_at,
          base || jsonb_build_object(
            'adventure_kind', run.kind, 'region', run.region_key, 'narrative_version', run.narrative_version,
            'template_id', run.template_id,
            'minutes_after_return', greatest(0, round(extract(epoch from run.claimed_at - run.returns_at) / 60))));
      end if;
    end if;
  end if;

  -- Milestones first reached by this settlement (the response lists each once; replays list none).
  for m in select * from jsonb_array_elements(coalesce(resp -> 'milestones', '[]'::jsonb)) loop
    if m ->> 'kind' = 'streak_milestone' then
      perform private.emit(new.user_id, 'streak_milestone_reached', sid || '|streak_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('streak_length', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'level_up' then
      perform private.emit(new.user_id, 'level_reached', sid || '|level_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('level', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'growth_stage_up' then
      perform private.emit(new.user_id, 'growth_stage_reached', sid || '|growth_stage_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('growth_stage', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'story_milestone' then
      perform private.emit(new.user_id, 'story_milestone_reached', sid || '|story_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object(
          'milestone', m ->> 'value', 'region', run.region_key, 'narrative_version', run.narrative_version));
    end if;
  end loop;
  return null;
exception when others then
  raise warning 'analytics outbox (settlement) skipped: % (%)', sqlstate, sqlerrm;
  return null;
end;
$$;

create trigger analytics_outbox_on_settlement
  after update of response on public.activity_settlements
  for each row
  when (old.response = '{}'::jsonb and new.response <> '{}'::jsonb)
  execute function private.outbox_on_settlement();

-- ── Scripture-active days ────────────────────────────────
create function private.outbox_on_active_day()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  s public.activity_settlements%rowtype;
  streak jsonb := private.current_streak(new.user_id);
  prev public.user_daily_activity%rowtype;
begin
  select * into s from public.activity_settlements where activity_session_id = new.first_activity_session_id;
  perform private.emit(new.user_id, 'scripture_day_active', s.activity_session_id || '|scripture_day_active',
    s.completed_at, private.settlement_event_base(s) || jsonb_build_object(
      'streak_current', (streak ->> 'current')::integer,
      'active_days_total', (streak ->> 'activeDaysTotal')::integer));

  -- Grace: the new day is the latest, one whole day was missed before it, and the run
  -- continued anyway. (A late sync that fills an older gap is not reported.)
  if not exists (select 1 from public.user_daily_activity a
                 where a.user_id = new.user_id and a.day_start > new.day_start) then
    select * into prev from public.user_daily_activity a
      where a.user_id = new.user_id and a.day_start < new.day_start
      order by a.day_start desc limit 1;
    if prev.local_date is not null
       and private.missed_days_between(prev.local_date, prev.time_zone, new.local_date, new.time_zone) = 1
       and (streak ->> 'current')::integer >= 2 then
      perform private.emit(new.user_id, 'streak_grace_applied', s.activity_session_id || '|streak_grace_applied',
        s.completed_at, private.settlement_event_base(s) || jsonb_build_object(
          'grace_date', to_char(new.local_date - 1, 'YYYY-MM-DD'),
          'streak_current', (streak ->> 'current')::integer));
    end if;
  end if;
  return null;
exception when others then
  raise warning 'analytics outbox (active day) skipped: % (%)', sqlstate, sqlerrm;
  return null;
end;
$$;

create trigger analytics_outbox_on_active_day
  after insert on public.user_daily_activity
  for each row execute function private.outbox_on_active_day();

-- ── Companion named ──────────────────────────────────────
-- Never the name (rule 7). The event id hashes the user id with the time of the change.
create function private.outbox_on_companion_named()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  tz text := (select u.time_zone from public.users u where u.id = new.user_id);
begin
  perform private.emit(new.user_id, 'companion_named',
    new.user_id || '|companion_named|' || extract(epoch from new.name_updated_at)::text, new.name_updated_at,
    jsonb_build_object(
      'app_version', null, 'platform', null,
      'local_date', case when tz is not null then to_char(private.local_date_of(new.name_updated_at, tz), 'YYYY-MM-DD') end,
      'time_zone', tz, 'activity_type', null, 'settle_delay_minutes', null,
      'is_rename', tg_op = 'UPDATE'));
  return null;
exception when others then
  raise warning 'analytics outbox (companion) skipped: % (%)', sqlstate, sqlerrm;
  return null;
end;
$$;

create trigger analytics_outbox_on_companion_adopted
  after insert on public.companions
  for each row execute function private.outbox_on_companion_named();
create trigger analytics_outbox_on_companion_renamed
  after update of name on public.companions
  for each row when (old.name is distinct from new.name)
  execute function private.outbox_on_companion_named();

-- ── settlement_rejected ──────────────────────────────────
-- The entry point (016) again, now recording non-retryable rejections: the error code only,
-- for a signed-in user with a valid session id. The rejected body's writes were rolled back
-- before this runs; the event is written in the caller's transaction.
create or replace function private.settle(activity_type text, request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code text;
  detail text;
  response jsonb;
  uid uuid := auth.uid();
begin
  if activity_type = 'adventure_step' then
    return private.settle_adventure_core(request);
  end if;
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
  if code not in ('not_authenticated', 'server_error') and uid is not null
     and private.is_uuid(response ->> 'activitySessionId')
     and exists (select 1 from public.users u where u.id = uid) then
    begin
      perform private.emit(uid, 'settlement_rejected', (response ->> 'activitySessionId') || '|settlement_rejected',
        private.server_now(), jsonb_build_object(
          'app_version', request ->> 'appVersion', 'platform', null, 'local_date', null, 'time_zone', null,
          'activity_type', activity_type, 'settle_delay_minutes', null, 'error', code));
    exception when others then
      raise warning 'analytics outbox (rejection) skipped: % (%)', sqlstate, sqlerrm;
    end;
  end if;
  return response;
end;
$$;

-- ── Grants ───────────────────────────────────────────────
revoke all on function private.event_id(text) from public, anon, authenticated;
revoke all on function private.json_number(jsonb) from public, anon, authenticated;
revoke all on function private.json_boolean(jsonb) from public, anon, authenticated;
revoke all on function private.emit(uuid, text, text, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function private.settlement_event_base(public.activity_settlements) from public, anon, authenticated;
revoke all on function private.outbox_on_settlement() from public, anon, authenticated;
revoke all on function private.outbox_on_active_day() from public, anon, authenticated;
revoke all on function private.outbox_on_companion_named() from public, anon, authenticated;
revoke all on function private.settle(text, jsonb) from public, anon;
grant execute on function private.settle(text, jsonb) to authenticated;
