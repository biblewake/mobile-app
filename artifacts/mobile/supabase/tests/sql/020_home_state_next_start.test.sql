-- SQL tests for migration 020 (get_home_state().nextStart), through the public RPCs.
--
-- One transaction: BEGIN … ROLLBACK (it creates a throwaway auth user; test data never
-- commits). The last SELECT before the ROLLBACK returns {"all_checks_passed": true}.

-- Recall scores here stay below 0.9, so these runs earn no mastery bonus (migration 021);
-- 021_mastery_bonuses.test.sql covers the bonuses.

begin;

create temp table _r (label text primary key, res jsonb not null);

create function pg_temp.call(fn text, at_utc text, req jsonb, label text)
returns jsonb
language plpgsql
as $$
declare
  r jsonb;
begin
  perform set_config('request.jwt.claims', '{"sub": "ffffffff-0000-4000-8000-000000000002", "role": "authenticated"}', true);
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
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000002', 'startedAtUtc', at_utc, 'completedAtUtc', at_utc,
    'deviceTimeZone', 'America/Chicago', 'clientCreatedAtUtc', at_utc, 'clientSentAtUtc', at_utc, 'appVersion', '2.0.0');
$$;

create function pg_temp.lesson(kind text, sid uuid, at_utc text)
returns jsonb
language sql
as $$
  select pg_temp.base(kind, sid, at_utc) || jsonb_build_object('passagePath', 'rooted-in-the-word/unit-01/1jn-4-19',
    'contentVersionRef', 'rooted-in-the-word/unit-01@1', 'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 6,
    'exercisesTotal', 6, 'hintsUsed', 0, 'unaidedRecallScore', 0.88, 'locale', 'en', 'mode', 'read',
    'wasScheduled', true, 'passed', true, 'recallScore', 0.88);
$$;

create function pg_temp.flight(step text, kind text, sid uuid, run uuid, at_utc text)
returns jsonb
language sql
as $$
  select pg_temp.base('adventure_step', sid, at_utc)
    || jsonb_build_object('adventureRunId', run, 'step', step, 'adventureKind', kind);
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
values ('ffffffff-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'home-next-start@example.invalid');

select pg_temp.call('get_home_state', '2026-12-01T13:00:00Z', null, 'new');
select pg_temp.call('settle_adventure_step', '2026-12-01T16:00:00Z',
  pg_temp.flight('start', 'intro', 'ffffffff-2222-4000-8000-000000000011', 'ffffffff-3333-4000-8000-000000000011',
                 '2026-12-01T16:00:00Z'), 'intro.start');
select pg_temp.call('get_home_state', '2026-12-01T16:00:05Z', null, 'intro_active');
select pg_temp.call('settle_adventure_step', '2026-12-01T16:00:10Z',
  pg_temp.flight('claim', 'intro', 'ffffffff-2222-4000-8000-000000000012', 'ffffffff-3333-4000-8000-000000000011',
                 '2026-12-01T16:00:10Z'), 'intro.claim');
select pg_temp.call('get_home_state', '2026-12-01T16:00:20Z', null, 'after_intro');

-- 2 December: a lesson, a confession, a review (20 + 20 + 15) and an alarm recital fill the bar.
select pg_temp.call('settle_lesson', '2026-12-02T15:00:00Z',
  pg_temp.lesson('lesson', 'ffffffff-1111-4000-8000-000000000011', '2026-12-02T15:00:00Z'), 'earn.lesson');
select pg_temp.call('settle_confession', '2026-12-02T15:01:00Z',
  pg_temp.lesson('confession', 'ffffffff-1111-4000-8000-000000000012', '2026-12-02T15:01:00Z'), 'earn.confession');
select pg_temp.call('settle_review', '2026-12-02T15:02:00Z',
  pg_temp.lesson('review', 'ffffffff-1111-4000-8000-000000000013', '2026-12-02T15:02:00Z'), 'earn.review');
select pg_temp.call('get_home_state', '2026-12-02T15:03:00Z', null, 'almost_full');
select pg_temp.call('settle_alarm_recital', '2026-12-02T15:10:00Z',
  pg_temp.base('alarm_recital', 'ffffffff-1111-4000-8000-000000000014', '2026-12-02T15:10:00Z') || jsonb_build_object(
    'occurrence', jsonb_build_object(
      'occurrenceId', private.alarm_occurrence_id('ffffffff-4444-4000-8000-000000000002', '2026-12-02T15:00:00Z'),
      'alarmId', 'ffffffff-4444-4000-8000-000000000002', 'scheduledForUtc', '2026-12-02T15:00:00Z',
      'kind', 'scheduled', 'snoozeCount', 0),
    'mode', 'declare', 'outcome', 'declared', 'scripture', null,
    'evidence', jsonb_build_object('method', 'none', 'score', null, 'passMark', null, 'scoredOffline', false,
      'attempts', 1, 'hintsUsed', 0)), 'earn.recital');
select pg_temp.call('get_home_state', '2026-12-02T15:59:00Z', null, 'full_bar');
select pg_temp.call('settle_adventure_step', '2026-12-02T16:00:00Z',
  pg_temp.flight('start', 'standard', 'ffffffff-2222-4000-8000-000000000013', 'ffffffff-3333-4000-8000-000000000012',
                 '2026-12-02T16:00:00Z'), 'std.start');
select pg_temp.call('settle_adventure_step', '2026-12-02T16:50:00Z',
  pg_temp.flight('claim', 'standard', 'ffffffff-2222-4000-8000-000000000014', 'ffffffff-3333-4000-8000-000000000012',
                 '2026-12-02T16:50:00Z'), 'std.claim');
select pg_temp.call('get_home_state', '2026-12-02T17:00:00Z', null, 'flown_today');

do $$
begin
  perform pg_temp.check((select res -> 'nextStart' from _r where label = 'new') = '{"ok": true, "kind": "intro"}',
    'a new user can start the intro');
  perform pg_temp.check((select res -> 'nextStart' from _r where label = 'intro_active') = '{"ok": false, "reason": "active_flight"}',
    'nothing starts while a run is unclaimed');
  perform pg_temp.check((select res -> 'nextStart' from _r where label = 'after_intro') = '{"ok": false, "reason": "energy_low"}',
    'after the intro: a standard flight needs a full bar');
  perform pg_temp.check((select (res #>> '{balances,energy}')::int from _r where label = 'almost_full') = 55
    and (select res -> 'nextStart' from _r where label = 'almost_full') = '{"ok": false, "reason": "energy_low"}', '55 is not enough');
  perform pg_temp.check((select res -> 'nextStart' from _r where label = 'full_bar') = '{"ok": true, "kind": "standard"}',
    'a full bar: a standard flight can start');
  perform pg_temp.check((select res ->> 'status' from _r where label = 'std.start') = 'settled'
    and (select res ->> 'status' from _r where label = 'std.claim') = 'settled', 'the flight the dry run allowed did start');
  perform pg_temp.check((select res -> 'nextStart' from _r where label = 'flown_today') = '{"ok": false, "reason": "flown_today"}',
    'one standard flight a local day');
  perform pg_temp.check(not exists (select 1 from public.adventure_runs a
    where a.user_id = 'ffffffff-0000-4000-8000-000000000002' and a.adventure_run_id not in
      ('ffffffff-3333-4000-8000-000000000011', 'ffffffff-3333-4000-8000-000000000012')), 'the dry run never starts a flight');
end $$;

select jsonb_build_object('all_checks_passed', true, 'calls_recorded', (select count(*) from _r)) as result;

rollback;
