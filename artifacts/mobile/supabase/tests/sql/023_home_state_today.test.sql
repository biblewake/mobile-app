-- SQL tests for migration 023 (get_home_state().today), through the public RPCs.
--
-- One transaction: BEGIN … ROLLBACK (it creates a throwaway auth user; test data never
-- commits). The last SELECT before the ROLLBACK returns {"all_checks_passed": true}.
--
-- The user is in America/Chicago (UTC−6 in December). Times below are UTC.
--   Dec 3 (local): only things that must NOT count: a test alarm, a missed alarm, a failed
--                  recital, a safe stop, an uncompleted lesson and an uncompleted confession.
--   Dec 4 (local): a qualifying declared alarm; a lesson, then a second lesson (capped);
--                  a confession. Then Dec 5 opens with nothing.
--   Dec 6 (local): only a review that was not scheduled (still counts, streak contract).

begin;

create temp table _r (label text primary key, res jsonb not null);

create function pg_temp.call(fn text, at_utc text, req jsonb, label text)
returns jsonb
language plpgsql
as $$
declare
  r jsonb;
begin
  perform set_config('request.jwt.claims', '{"sub": "ffffffff-0000-4000-8000-000000000023", "role": "authenticated"}', true);
  perform set_config('bible_wake.test_now', at_utc, true);
  execute 'set local role authenticated';
  if req is null then
    execute format('select public.%I()', fn) into r;
  else
    execute format('select public.%I($1)', fn) into r using req;
  end if;
  execute 'reset role';
  insert into _r values (label, r);
  return r;
end;
$$;

create function pg_temp.base(kind text, sid uuid, at_utc text)
returns jsonb
language sql
as $$
  select jsonb_build_object('schemaVersion', '1.1.0', 'activityType', kind, 'activitySessionId', sid,
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000023', 'startedAtUtc', at_utc, 'completedAtUtc', at_utc,
    'deviceTimeZone', 'America/Chicago', 'clientCreatedAtUtc', at_utc, 'clientSentAtUtc', at_utc, 'appVersion', '2.0.0');
$$;

-- A lesson, review or confession body (the same fields 020's test uses; extra keys are ignored by type).
create function pg_temp.activity(kind text, sid uuid, at_utc text, completed boolean, was_scheduled boolean default true)
returns jsonb
language sql
as $$
  select pg_temp.base(kind, sid, at_utc) || jsonb_build_object('passagePath', 'rooted-in-the-word/unit-01/1jn-4-19',
    'contentVersionRef', 'rooted-in-the-word/unit-01@1', 'edition', 'engwebp', 'completed', completed,
    'exercisesCompleted', 6, 'exercisesTotal', 6, 'hintsUsed', 0, 'unaidedRecallScore', 0.5, 'locale', 'en',
    'mode', 'read', 'wasScheduled', was_scheduled, 'passed', true, 'recallScore', 0.5);
$$;

create function pg_temp.recital(sid uuid, alarm uuid, scheduled_utc text, at_utc text, kind text, mode text, outcome text)
returns jsonb
language sql
as $$
  select pg_temp.base('alarm_recital', sid, at_utc) || jsonb_build_object(
    'occurrence', jsonb_build_object(
      'occurrenceId', private.alarm_occurrence_id(alarm, scheduled_utc::timestamptz),
      'alarmId', alarm, 'scheduledForUtc', scheduled_utc, 'kind', kind, 'snoozeCount', 2),
    'mode', mode, 'outcome', outcome, 'scripture', null,
    'evidence', jsonb_build_object('method', 'none', 'score', null, 'passMark', null, 'scoredOffline', false,
      'attempts', 1, 'hintsUsed', 0));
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
values ('ffffffff-0000-4000-8000-000000000023', 'authenticated', 'authenticated', 'home-today@example.invalid');

-- A brand-new user: today exists, all false.
select pg_temp.call('get_home_state', '2026-12-03T14:00:00Z', null, 'new');

-- Dec 3 local: none of these count.
select pg_temp.call('settle_alarm_recital', '2026-12-03T14:05:00Z',
  pg_temp.recital('ffffffff-1111-4000-8000-000000002301', 'ffffffff-4444-4000-8000-000000002301',
                  '2026-12-03T14:00:00Z', '2026-12-03T14:05:00Z', 'test', 'declare', 'declared'), 'd3.test_alarm');
select pg_temp.call('settle_alarm_recital', '2026-12-03T14:40:00Z',
  pg_temp.recital('ffffffff-1111-4000-8000-000000002302', 'ffffffff-4444-4000-8000-000000002302',
                  '2026-12-03T14:30:00Z', '2026-12-03T14:40:00Z', 'scheduled', 'memory', 'missed'), 'd3.missed');
select pg_temp.call('settle_alarm_recital', '2026-12-03T15:10:00Z',
  pg_temp.recital('ffffffff-1111-4000-8000-000000002303', 'ffffffff-4444-4000-8000-000000002303',
                  '2026-12-03T15:00:00Z', '2026-12-03T15:10:00Z', 'scheduled', 'memory', 'recited_failed'), 'd3.failed');
select pg_temp.call('settle_alarm_recital', '2026-12-03T15:40:00Z',
  pg_temp.recital('ffffffff-1111-4000-8000-000000002304', 'ffffffff-4444-4000-8000-000000002304',
                  '2026-12-03T15:30:00Z', '2026-12-03T15:40:00Z', 'scheduled', 'memory', 'stopped_without_recital'), 'd3.safe_stop');
select pg_temp.call('settle_lesson', '2026-12-03T16:00:00Z',
  pg_temp.activity('lesson', 'ffffffff-1111-4000-8000-000000002305', '2026-12-03T16:00:00Z', false), 'd3.lesson_unfinished');
select pg_temp.call('settle_confession', '2026-12-03T16:05:00Z',
  pg_temp.activity('confession', 'ffffffff-1111-4000-8000-000000002306', '2026-12-03T16:05:00Z', false), 'd3.confession_unfinished');
select pg_temp.call('get_home_state', '2026-12-03T17:00:00Z', null, 'd3');

-- Dec 4 local: a snoozed (snoozeCount 2) but declared alarm, a lesson, a capped second lesson, a confession.
select pg_temp.call('settle_alarm_recital', '2026-12-04T13:10:00Z',
  pg_temp.recital('ffffffff-1111-4000-8000-000000002311', 'ffffffff-4444-4000-8000-000000002311',
                  '2026-12-04T13:00:00Z', '2026-12-04T13:10:00Z', 'scheduled', 'declare', 'declared'), 'd4.alarm');
select pg_temp.call('get_home_state', '2026-12-04T13:11:00Z', null, 'd4_after_alarm');
select pg_temp.call('settle_lesson', '2026-12-04T14:00:00Z',
  pg_temp.activity('lesson', 'ffffffff-1111-4000-8000-000000002312', '2026-12-04T14:00:00Z', true), 'd4.lesson');
select pg_temp.call('settle_lesson', '2026-12-04T14:30:00Z',
  pg_temp.activity('lesson', 'ffffffff-1111-4000-8000-000000002313', '2026-12-04T14:30:00Z', true), 'd4.lesson_capped');
select pg_temp.call('settle_confession', '2026-12-04T15:00:00Z',
  pg_temp.activity('confession', 'ffffffff-1111-4000-8000-000000002314', '2026-12-04T15:00:00Z', true), 'd4.confession');
select pg_temp.call('get_home_state', '2026-12-04T15:01:00Z', null, 'd4');

-- Dec 5 local (after local midnight, 06:00Z): yesterday's activity doesn't light today.
select pg_temp.call('get_home_state', '2026-12-05T07:00:00Z', null, 'd5');

-- Dec 6 local: an unscheduled review still counts toward the streak, so Memorize is lit.
select pg_temp.call('settle_review', '2026-12-06T15:00:00Z',
  pg_temp.activity('review', 'ffffffff-1111-4000-8000-000000002321', '2026-12-06T15:00:00Z', true, false), 'd6.review');
select pg_temp.call('get_home_state', '2026-12-06T15:01:00Z', null, 'd6');

do $$
declare
  t jsonb;
begin
  -- The helper, for every reason settlement can store.
  perform pg_temp.check(private.settlement_qualifies(true, null), 'rewarded counts');
  perform pg_temp.check(private.settlement_qualifies(false, 'daily_cap_reached'), 'a capped activity counts');
  perform pg_temp.check(private.settlement_qualifies(false, 'already_rewarded_occurrence'), 'a re-settled occurrence counts');
  perform pg_temp.check(private.settlement_qualifies(false, 'not_scheduled_review'), 'an unscheduled review counts');
  perform pg_temp.check(not private.settlement_qualifies(false, 'test_alarm'), 'test alarm');
  perform pg_temp.check(not private.settlement_qualifies(false, 'normal_alarm'), 'normal alarm');
  perform pg_temp.check(not private.settlement_qualifies(false, 'outcome_not_qualifying'), 'outcome not qualifying');
  perform pg_temp.check(not private.settlement_qualifies(false, 'outside_alarm_window'), 'outside alarm window');
  perform pg_temp.check(not private.settlement_qualifies(false, 'outside_offline_window'), 'outside offline window');
  perform pg_temp.check(not private.settlement_qualifies(false, 'not_completed'), 'not completed');
  perform pg_temp.check(not private.settlement_qualifies(null, null), 'null is not a pass');

  -- The stored reasons the integration relies on.
  perform pg_temp.check((select not_rewarded_reason from public.activity_settlements
    where activity_session_id = 'ffffffff-1111-4000-8000-000000002313') = 'daily_cap_reached', 'the second lesson was capped');
  perform pg_temp.check((select not_rewarded_reason from public.activity_settlements
    where activity_session_id = 'ffffffff-1111-4000-8000-000000002301') = 'test_alarm', 'the test alarm was a test');

  t := (select res -> 'today' from _r where label = 'new');
  perform pg_temp.check(t = '{"localDate": "2026-12-03", "wake": false, "memorize": false, "confess": false}',
    'a new user: today, all false: ' || t::text);

  t := (select res -> 'today' from _r where label = 'd3');
  perform pg_temp.check(t = '{"localDate": "2026-12-03", "wake": false, "memorize": false, "confess": false}',
    'test, missed, failed, safe-stop alarms and unfinished sessions light nothing: ' || t::text);
  perform pg_temp.check((select (res #>> '{streak,current}')::int from _r where label = 'd3') = 0,
    'and the streak agrees: nothing counted on Dec 3');

  t := (select res -> 'today' from _r where label = 'd4_after_alarm');
  perform pg_temp.check(t = '{"localDate": "2026-12-04", "wake": true, "memorize": false, "confess": false}',
    'a declared (snoozed) alarm lights Wake only: ' || t::text);

  t := (select res -> 'today' from _r where label = 'd4');
  perform pg_temp.check(t = '{"localDate": "2026-12-04", "wake": true, "memorize": true, "confess": true}',
    'Dec 4: all three: ' || t::text);
  perform pg_temp.check((select res #>> '{streak,lastActiveLocalDate}' from _r where label = 'd4') = '2026-12-04',
    'the streak counts Dec 4 too');

  t := (select res -> 'today' from _r where label = 'd5');
  perform pg_temp.check(t = '{"localDate": "2026-12-05", "wake": false, "memorize": false, "confess": false}',
    'another local date: yesterday does not count: ' || t::text);

  t := (select res -> 'today' from _r where label = 'd6');
  perform pg_temp.check(t = '{"localDate": "2026-12-06", "wake": false, "memorize": true, "confess": false}',
    'an unscheduled review lights Memorize: ' || t::text);

  -- Everything 020 returned is still there.
  perform pg_temp.check((select res ?& array['serverNowUtc', 'balances', 'streak', 'activeRun', 'activeRunState',
    'nextStart', 'story', 'today'] from _r where label = 'd4'), 'all HomeState keys present');
end;
$$;

select jsonb_build_object('all_checks_passed', true) as result;

rollback;
