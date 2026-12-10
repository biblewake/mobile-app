-- SQL tests for migration 017 (analytics outbox), through the public RPCs as `authenticated`.
--
-- It runs as ONE transaction that opens with BEGIN and ends with ROLLBACK, because it creates
-- throwaway auth users: test data never commits, even on the NEW project. Send the file whole.
-- The last SELECT before the ROLLBACK returns {"all_checks_passed": true, "keys": {...}};
-- `keys` (each event's property names) is saved as supabase/tests/outbox-keys.snapshot.json
-- and checked against the event dictionary by outbox-keys.test.mjs.

-- Recall scores here stay below 0.9, so these runs earn no mastery bonus (migration 021);
-- 021_mastery_bonuses.test.sql covers the bonuses.

begin;

create temp table _r (label text primary key, res jsonb not null);

create function pg_temp.call(fn text, uid uuid, at_utc text, req jsonb, label text)
returns jsonb
language plpgsql
as $$
declare
  r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('bible_wake.test_now', at_utc, true);
  execute 'set local role authenticated';
  execute format('select public.%I($1)', fn) into r using req;
  execute 'reset role';
  insert into _r values (label, r);
  return r;
end;
$$;

create function pg_temp.base(kind text, sid uuid, at_utc text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', kind, 'activitySessionId', sid,
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000002',
    'startedAtUtc', at_utc, 'completedAtUtc', at_utc, 'deviceTimeZone', 'America/Chicago',
    'clientCreatedAtUtc', at_utc, 'clientSentAtUtc', at_utc, 'appVersion', '2.0.0');
$$;

create function pg_temp.lesson(kind text, sid uuid, at_utc text, passage text default 'rooted-in-the-word/unit-01/1jn-4-19')
returns jsonb
language sql
as $$
  select pg_temp.base(kind, sid, at_utc) || jsonb_build_object(
    'passagePath', passage, 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 6, 'exercisesTotal', 6, 'hintsUsed', 1,
    'unaidedRecallScore', 0.876, 'wasScheduled', true, 'passed', true, 'recallScore', 0.88, 'locale', 'en', 'mode', 'spoken');
$$;

create function pg_temp.recital(sid uuid, scheduled text, at_utc text, kind text default 'scheduled')
returns jsonb
language sql
as $$
  select pg_temp.base('alarm_recital', sid, at_utc) || jsonb_build_object(
    'occurrence', jsonb_build_object(
      'occurrenceId', case when kind = 'scheduled'
                           then private.alarm_occurrence_id('3f2b6c1e-8d4a-4f7b-9c2e-0000000000e1', scheduled::timestamptz)
                           else gen_random_uuid() end,
      'alarmId', '3f2b6c1e-8d4a-4f7b-9c2e-0000000000e1',
      'scheduledForUtc', case when kind = 'scheduled' then scheduled end, 'kind', kind, 'snoozeCount', 1),
    'mode', 'memory', 'outcome', 'recited_passed',
    'scripture', jsonb_build_object('passagePath', 'rooted-in-the-word/unit-01/jhn-3-16',
      'contentVersionRef', 'rooted-in-the-word/unit-01@1', 'ref', jsonb_build_object('book', 'JHN', 'chapter', 3, 'verse', 16),
      'edition', 'engwebp'),
    'evidence', jsonb_build_object('method', 'speech', 'score', 0.8849, 'passMark', 0.8, 'scoredOffline', true,
      'attempts', 2, 'hintsUsed', 0));
$$;

create function pg_temp.check(ok boolean, what text)
returns void
language plpgsql
as $$
begin
  if ok is distinct from true then
    raise exception 'FAIL: %', what;
  end if;
end;
$$;

insert into auth.users (id, aud, role, email)
select ('eeeeeeee-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'authenticated', 'authenticated',
       'outbox-test-' || n || '@example.invalid'
from generate_series(1, 2) as n;

-- User 1: a companion, an alarm (with a replay and a test ring), 7 daily lessons, a review, a
-- confession, a rejection and the intro flight.
select pg_temp.call('set_companion_name', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-01T14:00:00Z',
  '{"name": "Pip", "chosenAtUtc": "2026-12-01T14:00:00Z"}', 'name.adopt');
select pg_temp.call('set_companion_name', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-01T14:01:00Z',
  '{"name": "Pip Junior", "chosenAtUtc": "2026-12-01T14:01:00Z"}', 'name.rename');
select pg_temp.call('set_companion_name', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-01T14:02:00Z',
  '{"name": "Pip Junior", "chosenAtUtc": "2026-12-01T14:02:00Z"}', 'name.same');
-- Settled 30 s after completion (within the skew tolerance, so the device time stands).
select pg_temp.call('settle_alarm_recital', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-01T12:34:30Z',
  pg_temp.recital('7c9e6679-7425-40de-944b-e07fc1f90ae7', '2026-12-01T12:30:00Z', '2026-12-01T12:34:00Z'), 'alarm');
select pg_temp.call('settle_alarm_recital', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-01T12:41:00Z',
  jsonb_set(pg_temp.recital('7c9e6679-7425-40de-944b-e07fc1f90ae7', '2026-12-01T12:30:00Z', '2026-12-01T12:34:00Z'),
            '{clientSentAtUtc}', '"2026-12-01T12:41:00Z"'), 'alarm.replay');
select pg_temp.call('settle_alarm_recital', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-01T13:00:00Z',
  pg_temp.recital('eeeeeeee-1111-4000-8000-000000000001', null, '2026-12-01T13:00:00Z', 'test'), 'alarm.test_ring');
do $$
begin
  for n in 0 .. 6 loop
    perform pg_temp.call('settle_lesson', 'eeeeeeee-0000-4000-8000-000000000001',
      to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.lesson('lesson', ('eeeeeeee-2222-4000-8000-00000000000' || n)::uuid,
        to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'lesson.' || (n + 1));
  end loop;
end $$;
select pg_temp.call('settle_review', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-07T16:00:00Z',
  pg_temp.lesson('review', 'eeeeeeee-3333-4000-8000-000000000001', '2026-12-07T16:00:00Z'), 'review');
select pg_temp.call('settle_confession', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-07T16:10:00Z',
  pg_temp.lesson('confession', 'eeeeeeee-3333-4000-8000-000000000002', '2026-12-07T16:10:00Z'), 'confession');
select pg_temp.call('settle_lesson', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-07T16:20:00Z',
  pg_temp.lesson('lesson', 'eeeeeeee-3333-4000-8000-000000000003', '2026-12-07T16:20:00Z', 'rooted-in-the-word/unit-01/gen-1-1'),
  'rejected');
select pg_temp.call('settle_adventure_step', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-07T17:00:00Z',
  pg_temp.base('adventure_step', 'eeeeeeee-4444-4000-8000-000000000001', '2026-12-07T17:00:00Z')
  || '{"adventureRunId": "eeeeeeee-5555-4000-8000-000000000001", "step": "start", "adventureKind": "intro"}', 'flight.start');
select pg_temp.call('settle_adventure_step', 'eeeeeeee-0000-4000-8000-000000000001', '2026-12-07T17:05:00Z',
  pg_temp.base('adventure_step', 'eeeeeeee-4444-4000-8000-000000000002', '2026-12-07T17:05:00Z')
  || '{"adventureRunId": "eeeeeeee-5555-4000-8000-000000000001", "step": "claim", "adventureKind": "intro"}', 'flight.claim');

-- User 2: a grace day (active on 1 and 2 December, missed the 3rd, back on the 4th).
do $$
declare
  n integer;
begin
  foreach n in array array[0, 1, 3] loop
    perform pg_temp.call('settle_lesson', 'eeeeeeee-0000-4000-8000-000000000002',
      to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.lesson('lesson', ('eeeeeeee-6666-4000-8000-00000000000' || n)::uuid,
        to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'grace.' || n);
  end loop;
end $$;

do $$
declare
  u1 uuid := 'eeeeeeee-0000-4000-8000-000000000001';
  n integer;
  e jsonb;
begin
  -- The dictionary's test vectors.
  perform pg_temp.check(private.event_id('7c9e6679-7425-40de-944b-e07fc1f90ae7|alarm_recital_settled')
    = 'a8b2aa96-f2ef-5f41-9c59-7a487f6006b0', 'event id vector 1');
  perform pg_temp.check(private.event_id('7c9e6679-7425-40de-944b-e07fc1f90ae7|streak_milestone_reached|7')
    = 'f94b7c7d-f923-57d3-b5ef-dcd143781ec6', 'event id vector 2');

  -- One event per settled session; none on replay; none for a test ring.
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1 and name = 'alarm_recital_settled') = 1,
    'one alarm_recital_settled: the replay and the test ring add none');
  perform pg_temp.check(exists (select 1 from public.analytics_outbox
    where event_id = 'a8b2aa96-f2ef-5f41-9c59-7a487f6006b0'), 'the alarm event has the vector''s id');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1 and name = 'lesson_settled') = 7, '7 lessons');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1 and name = 'scripture_day_active') = 7,
    '7 Scripture-active days (the alarm and the first lesson share a day)');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1 and name = 'streak_milestone_reached') = 1
    and (select (properties ->> 'streak_length')::int from public.analytics_outbox where user_id = u1 and name = 'streak_milestone_reached') = 7,
    'streak milestone 7, once');
  perform pg_temp.check((select array_agg((properties ->> 'level')::int order by occurred_at) from public.analytics_outbox
    where user_id = u1 and name = 'level_reached') = array[2, 3], 'levels 2 and 3 (270 XP), once each');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1 and name = 'growth_stage_reached') = 1,
    'growth stage 1, once');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1 and name in ('review_settled', 'confession_settled')) = 2,
    'review and confession');
  perform pg_temp.check((select properties ->> 'error' from public.analytics_outbox where user_id = u1 and name = 'settlement_rejected')
    = 'unknown_content', 'rejection recorded with its code only');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u1
    and name in ('adventure_started', 'adventure_claimed', 'story_milestone_reached')) = 3, 'flight start, claim and intro milestone');
  perform pg_temp.check((select properties ->> 'milestone' from public.analytics_outbox where user_id = u1 and name = 'story_milestone_reached')
    = 'intro_claimed', 'story milestone');
  perform pg_temp.check((select array_agg((properties ->> 'is_rename')::boolean order by occurred_at) from public.analytics_outbox
    where user_id = u1 and name = 'companion_named') = array[false, true], 'adopt and rename; the same name adds nothing');
  perform pg_temp.check(not exists (select 1 from public.analytics_outbox where properties ? 'name' or properties::text like '%Pip%'),
    'never the companion''s name');

  -- Grace day for user 2.
  e := (select properties from public.analytics_outbox
        where user_id = 'eeeeeeee-0000-4000-8000-000000000002' and name = 'streak_grace_applied');
  perform pg_temp.check(e ->> 'grace_date' = '2026-12-03' and (e ->> 'streak_current')::int = 3, 'grace applied on 3 December');

  -- Every row: the id matches its property, common properties are present, values are typed.
  perform pg_temp.check(not exists (select 1 from public.analytics_outbox
    where properties ->> 'event_id' <> event_id::text or properties ->> 'schema_version' <> '1.1.0'
       or not properties ? 'occurred_at_utc' or not properties ? 'platform'), 'common properties');
  e := (select properties from public.analytics_outbox where event_id = 'a8b2aa96-f2ef-5f41-9c59-7a487f6006b0');
  perform pg_temp.check((e ->> 'score')::numeric = 0.88 and (e ->> 'scored_offline')::boolean and (e ->> 'snooze_count')::int = 1
    and (e ->> 'minutes_after_scheduled')::int = 4 and e ->> 'local_date' = '2026-12-01' and (e ->> 'settle_delay_minutes')::int >= 0,
    'alarm properties typed and rounded');

  -- No client access at all.
  perform set_config('request.jwt.claims', '{"sub": "eeeeeeee-0000-4000-8000-000000000001", "role": "authenticated"}', true);
  set local role authenticated;
  begin
    select count(*) into n from public.analytics_outbox;
    raise exception 'FAIL: a client read the outbox';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- Each event's property names, for the snapshot test.
select jsonb_build_object(
  'all_checks_passed', true,
  'events', (select count(*) from public.analytics_outbox),
  'keys', (select jsonb_object_agg(name, keys) from (
             select distinct on (name) name,
                    (select jsonb_agg(k order by k) from jsonb_object_keys(properties) as k) as keys
             from public.analytics_outbox order by name) as s)) as result;

rollback;
