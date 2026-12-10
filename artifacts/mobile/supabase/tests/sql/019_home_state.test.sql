-- SQL tests for migration 019 (serverNowUtc and get_home_state), through the public RPCs.
--
-- It runs as ONE transaction that opens with BEGIN and ends with ROLLBACK, because it creates
-- throwaway auth users: test data never commits. Send the file whole; the last SELECT before
-- the ROLLBACK returns {"all_checks_passed": true}.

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
    'passagePath', passage, 'contentVersionRef', 'rooted-in-the-word/unit-01@1', 'edition', 'engwebp',
    'completed', true, 'exercisesCompleted', 6, 'exercisesTotal', 6, 'hintsUsed', 0, 'unaidedRecallScore', 0.88,
    'locale', 'en', 'mode', 'read');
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
values ('ffffffff-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'home-test-1@example.invalid');

-- A new user, before anything.
select pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T13:00:00Z', null, 'home.empty');

-- serverNowUtc on settlements, replays and (never) rejections.
select pg_temp.call('settle_lesson', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T15:00:00Z',
  pg_temp.lesson('lesson', 'ffffffff-1111-4000-8000-000000000001', '2026-12-01T15:00:00Z'), 'lesson');
select pg_temp.call('settle_lesson', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T15:02:00Z',
  jsonb_set(pg_temp.lesson('lesson', 'ffffffff-1111-4000-8000-000000000001', '2026-12-01T15:00:00Z'),
            '{clientSentAtUtc}', '"2026-12-01T15:02:00Z"'), 'lesson.replay');
select pg_temp.call('settle_lesson', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T15:03:00Z',
  pg_temp.lesson('lesson', 'ffffffff-1111-4000-8000-000000000002', '2026-12-01T15:03:00Z', 'rooted-in-the-word/unit-01/gen-1-1'),
  'lesson.rejected');

-- The intro: back at once, so the home state says ready; claimed, no active run.
select pg_temp.call('settle_adventure_step', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T16:00:00Z',
  pg_temp.flight('start', 'intro', 'ffffffff-2222-4000-8000-000000000001', 'ffffffff-3333-4000-8000-000000000001',
                 '2026-12-01T16:00:00Z'), 'intro.start');
select pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T16:00:05Z', null, 'home.intro_back');
select pg_temp.call('settle_adventure_step', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T16:00:10Z',
  pg_temp.flight('claim', 'intro', 'ffffffff-2222-4000-8000-000000000002', 'ffffffff-3333-4000-8000-000000000001',
                 '2026-12-01T16:00:10Z'), 'intro.claim');
select pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-01T16:00:20Z', null, 'home.after_intro');

-- A standard flight the next day: the 1 December lesson (+20), then a lesson and a confession
-- (+20 each) fill the bar; the review's +15 is capped at 60. Then in flight, then back, by the
-- server clock.
select pg_temp.call('settle_lesson', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T15:00:00Z',
  pg_temp.lesson('lesson', 'ffffffff-1111-4000-8000-000000000003', '2026-12-02T15:00:00Z'), 'earn.lesson');
select pg_temp.call('settle_confession', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T15:01:00Z',
  pg_temp.lesson('confession', 'ffffffff-1111-4000-8000-000000000004', '2026-12-02T15:01:00Z'), 'earn.confession');
select pg_temp.call('settle_review', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T15:02:00Z',
  pg_temp.lesson('review', 'ffffffff-1111-4000-8000-000000000005', '2026-12-02T15:02:00Z')
  || '{"wasScheduled": true, "passed": true, "recallScore": 0.88}', 'earn.review');
select pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T15:59:00Z', null, 'home.full_bar');
select pg_temp.call('settle_adventure_step', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T16:00:00Z',
  pg_temp.flight('start', 'standard', 'ffffffff-2222-4000-8000-000000000003', 'ffffffff-3333-4000-8000-000000000002',
                 '2026-12-02T16:00:00Z'), 'std.start');
select pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T16:10:00Z', null, 'home.in_flight');
select pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T16:45:00Z', null, 'home.back');

do $$
declare
  r jsonb;
  writes_before bigint;
begin
  r := (select res from _r where label = 'home.empty');
  perform pg_temp.check(r ->> 'serverNowUtc' = '2026-12-01T13:00:00.000Z' and r -> 'activeRun' = 'null'
    and r -> 'activeRunState' = 'null' and (r #>> '{balances,energy}')::int = 0 and (r #>> '{balances,energyCap}')::int = 60
    and r #> '{story,unlockedRegions}' = '["ark"]' and r #> '{story,claimedMilestones}' = '[]'
    and (r #>> '{story,completedStandardFlights}')::int = 0 and r #>> '{streak,status}' = 'none', 'home state for a new user');

  r := (select res from _r where label = 'lesson');
  perform pg_temp.check(r ->> 'serverNowUtc' = '2026-12-01T15:00:00.000Z', 'settled response carries serverNowUtc');
  r := (select res from _r where label = 'lesson.replay');
  perform pg_temp.check((r ->> 'replayed')::boolean and r ->> 'serverNowUtc' = '2026-12-01T15:02:00.000Z'
    and r ->> 'settledAtUtc' = '2026-12-01T15:00:00.000Z', 'replay: current serverNowUtc, original settledAtUtc');
  r := (select res from _r where label = 'lesson.rejected');
  perform pg_temp.check(r ->> 'status' = 'rejected' and not r ? 'serverNowUtc', 'rejections are unchanged');
  perform pg_temp.check((select res ->> 'serverNowUtc' from _r where label = 'intro.start') = '2026-12-01T16:00:00.000Z',
    'flight responses carry serverNowUtc');

  r := (select res from _r where label = 'home.intro_back');
  perform pg_temp.check(r ->> 'activeRunState' = 'ready' and r #>> '{activeRun,templateId}' = 'ark.intro'
    and r #>> '{activeRun,returnsAtUtc}' = '2026-12-01T16:00:00.000Z', 'intro back at once: ready');
  r := (select res from _r where label = 'home.after_intro');
  perform pg_temp.check(r -> 'activeRun' = 'null' and r #> '{story,claimedMilestones}' = '["intro_claimed"]',
    'after the claim: no active run, intro_claimed');

  perform pg_temp.check((select (res #>> '{balances,energy}')::int from _r where label = 'home.full_bar') = 60, 'a full bar');
  perform pg_temp.check((select res ->> 'status' from _r where label = 'std.start') = 'settled', 'standard flight started');
  r := (select res from _r where label = 'home.in_flight');
  perform pg_temp.check(r ->> 'activeRunState' = 'in_progress' and (r #>> '{balances,energy}')::int = 0
    and r #>> '{activeRun,returnsAtUtc}' = '2026-12-02T16:45:00.000Z' and r ->> 'serverNowUtc' = '2026-12-02T16:10:00.000Z',
    'in flight by the server clock (early class, 45 min)');
  perform pg_temp.check((select res ->> 'activeRunState' from _r where label = 'home.back') = 'ready',
    'back at returnsAt by the server clock');

  -- Read-only: reading the home state writes nothing.
  writes_before := (select count(*) from public.activity_settlements) + (select count(*) from public.analytics_outbox)
                 + (select count(*) from public.users);
  perform pg_temp.call('get_home_state', 'ffffffff-0000-4000-8000-000000000001', '2026-12-02T17:20:00Z', null, 'home.read_only');
  perform pg_temp.check((select count(*) from public.activity_settlements) + (select count(*) from public.analytics_outbox)
                        + (select count(*) from public.users) = writes_before, 'get_home_state writes nothing');

  -- Signed out: refused.
  begin
    perform pg_temp.call('get_home_state', null, '2026-12-02T17:20:00Z', null, 'home.signed_out');
    raise exception 'FAIL: signed-out home state';
  exception when invalid_authorization_specification then null;
  end;
end $$;

select jsonb_build_object('all_checks_passed', true, 'calls_recorded', (select count(*) from _r)) as result;

rollback;
