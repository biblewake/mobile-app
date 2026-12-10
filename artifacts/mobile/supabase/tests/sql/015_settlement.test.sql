-- SQL tests for migration 015 (settlement core): the reward settlement contract's worked
-- examples and invariants, run through the public RPCs as the `authenticated` role.
--
-- It runs as ONE transaction that opens with BEGIN and ends with ROLLBACK, because it creates
-- throwaway auth users: test data never commits, even on the NEW project. Send the file whole
-- (Supabase MCP execute_sql returns the last SELECT before the ROLLBACK; psql works the same).
-- That SELECT reports the number of recorded calls; any failure raises "FAIL: …". Each call
-- pins the server clock with bible_wake.test_now (private.server_now()).

-- Recall scores here stay below 0.9, so these runs earn no mastery bonus (migration 021);
-- 021_mastery_bonuses.test.sql covers the bonuses.

begin;

create temp table _r (label text primary key, res jsonb not null);

-- Calls an RPC as a signed-in user (or signed out when uid is null) at a given server time.
create function pg_temp.call(fn text, uid uuid, at_utc text, req jsonb, label text)
returns jsonb
language plpgsql
as $$
declare
  r jsonb;
begin
  perform set_config('request.jwt.claims',
    case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated')::text end, true);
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

create function pg_temp.base(kind text, sid uuid, completed text, sent text, tz text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', kind, 'activitySessionId', sid,
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000002',
    'startedAtUtc', completed, 'completedAtUtc', completed, 'deviceTimeZone', tz,
    'clientCreatedAtUtc', completed, 'clientSentAtUtc', sent, 'appVersion', '2.0.0');
$$;

create function pg_temp.recital(sid uuid, alarm uuid, scheduled text, completed text, sent text,
  tz text default 'America/Chicago', outcome text default 'recited_passed', kind text default 'scheduled',
  mode text default 'memory')
returns jsonb
language sql
as $$
  select pg_temp.base('alarm_recital', sid, completed, sent, tz) || jsonb_build_object(
    'occurrence', jsonb_build_object(
      'occurrenceId', case when kind = 'scheduled' then private.alarm_occurrence_id(alarm, scheduled::timestamptz) else gen_random_uuid() end,
      'alarmId', alarm,
      'scheduledForUtc', case when kind = 'scheduled' then scheduled end,
      'kind', kind, 'snoozeCount', 0),
    'mode', mode, 'outcome', outcome,
    'scripture', jsonb_build_object('passagePath', 'rooted-in-the-word/unit-01/jhn-3-16',
      'contentVersionRef', 'rooted-in-the-word/unit-01@1',
      'ref', jsonb_build_object('book', 'JHN', 'chapter', 3, 'verse', 16), 'edition', 'engwebp'),
    'evidence', jsonb_build_object('method', 'speech', 'score', 0.88, 'passMark', 0.8,
      'scoredOffline', false, 'attempts', 1, 'hintsUsed', 0));
$$;

create function pg_temp.lesson(sid uuid, completed text, sent text, tz text default 'America/Chicago')
returns jsonb
language sql
as $$
  select pg_temp.base('lesson', sid, completed, sent, tz) || jsonb_build_object(
    'passagePath', 'rooted-in-the-word/unit-01/1jn-4-19', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 6, 'exercisesTotal', 6,
    'hintsUsed', 0, 'unaidedRecallScore', 0.88);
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

-- Throwaway users (rolled back with the transaction).
insert into auth.users (id, aud, role, email)
select ('aaaaaaaa-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'authenticated', 'authenticated',
       'settlement-test-' || n || '@example.invalid'
from generate_series(1, 9) as n;

-- ── Worked example 1: retry ──────────────────────────────
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000001', '2026-12-08T12:34:01Z',
  pg_temp.recital('11111111-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:34:00Z'), 'we1.first');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000001', '2026-12-08T12:34:31Z',
  pg_temp.recital('11111111-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:34:31Z'), 'we1.retry');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000001', '2026-12-08T12:35:00Z',
  jsonb_set(pg_temp.recital('11111111-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:35:00Z'), '{evidence,hintsUsed}', '3'), 'we1.tampered');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000009', '2026-12-08T12:35:00Z',
  pg_temp.recital('11111111-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:35:00Z'), 'we1.other_user');

-- ── Worked example 2: offline sync ───────────────────────
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000002', '2026-12-09T15:00:00Z',
  pg_temp.recital('22222222-0000-4000-8000-000000000002', '3f2b6c1e-8d4a-4f7b-9c2e-000000000002',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-09T15:00:00Z'), 'we2.monday_synced');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000002', '2026-12-09T15:05:01Z',
  pg_temp.recital('22222222-0000-4000-8000-000000000003', '3f2b6c1e-8d4a-4f7b-9c2e-000000000002',
    '2026-12-09T12:30:00Z', '2026-12-09T15:05:00Z', '2026-12-09T15:05:00Z'), 'we2.tuesday');

-- ── Worked example 3: time-zone change ───────────────────
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000003', '2026-12-08T12:34:00Z',
  pg_temp.recital('33333333-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-000000000003',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:34:00Z'), 'we3.monday_chicago');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000003', '2026-12-09T07:15:00Z',
  pg_temp.lesson('33333333-0000-4000-8000-000000000002', '2026-12-09T07:15:00Z', '2026-12-09T07:15:00Z', 'Europe/London'),
  'we3.tuesday_london');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000003', '2026-12-09T07:16:00Z',
  pg_temp.lesson('33333333-0000-4000-8000-000000000003', '2026-12-08T13:34:00Z', '2026-12-09T07:16:00Z'),
  'we3.late_monday_sync');

-- ── An occurrence pays once (two devices; a pass after a failure) ─
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000004', '2026-12-08T12:34:30Z',
  pg_temp.recital('44444444-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-000000000004',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:34:30Z'), 'occ.phone');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000004', '2026-12-08T12:34:31Z',
  pg_temp.recital('44444444-0000-4000-8000-000000000002', '3f2b6c1e-8d4a-4f7b-9c2e-000000000004',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:20Z', '2026-12-08T12:34:31Z'), 'occ.tablet');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000004', '2026-12-09T12:33:00Z',
  pg_temp.recital('44444444-0000-4000-8000-000000000003', '3f2b6c1e-8d4a-4f7b-9c2e-000000000004',
    '2026-12-09T12:30:00Z', '2026-12-09T12:33:00Z', '2026-12-09T12:33:00Z', outcome => 'recited_failed'), 'occ.fail');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000004', '2026-12-09T12:34:00Z',
  pg_temp.recital('44444444-0000-4000-8000-000000000004', '3f2b6c1e-8d4a-4f7b-9c2e-000000000004',
    '2026-12-09T12:30:00Z', '2026-12-09T12:34:00Z', '2026-12-09T12:34:00Z'), 'occ.pass_after_fail');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000004', '2026-12-09T12:35:00Z',
  pg_temp.recital('44444444-0000-4000-8000-000000000005', '3f2b6c1e-8d4a-4f7b-9c2e-000000000004',
    '2026-12-09T12:30:00Z', '2026-12-09T12:35:00Z', '2026-12-09T12:35:00Z', outcome => 'recited_failed'), 'occ.fail_again');

-- ── Duplicate milestone: 7 daily lessons, then a replay ──
do $$
begin
  for n in 0 .. 6 loop
    perform pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000005',
      to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.lesson(('55555555-0000-4000-8000-00000000000' || n)::uuid,
        to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'ms.day' || (n + 1));
  end loop;
end $$;
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000005', '2026-12-07T15:01:00Z',
  pg_temp.lesson('55555555-0000-4000-8000-000000000006', '2026-12-07T15:00:00Z', '2026-12-07T15:01:00Z'), 'ms.day7_replay');

-- ── Order independence: the same five activities in two orders ─
do $$
declare
  reqs jsonb[] := array[
    pg_temp.recital('77777777-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-000000000007',
      '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-10T22:00:00Z'),
    pg_temp.lesson('77777777-0000-4000-8000-000000000002', '2026-12-08T13:34:00Z', '2026-12-10T22:00:00Z'),
    pg_temp.recital('77777777-0000-4000-8000-000000000003', '3f2b6c1e-8d4a-4f7b-9c2e-000000000007',
      '2026-12-09T12:30:00Z', '2026-12-09T12:35:00Z', '2026-12-10T22:00:00Z'),
    pg_temp.lesson('77777777-0000-4000-8000-000000000004', '2026-12-10T20:00:00Z', '2026-12-10T22:00:00Z'),
    pg_temp.lesson('77777777-0000-4000-8000-000000000005', '2026-12-10T21:00:00Z', '2026-12-10T22:00:00Z')];
  i integer;
  fn text;
begin
  foreach i in array array[1, 2, 3, 4, 5] loop
    fn := case when reqs[i] ->> 'activityType' = 'lesson' then 'settle_lesson' else 'settle_alarm_recital' end;
    perform pg_temp.call(fn, 'aaaaaaaa-0000-4000-8000-000000000007', '2026-12-10T22:00:00Z', reqs[i], 'order.a' || i);
  end loop;
  -- The same activities for another user, in a different order (fresh session ids; same alarm slots).
  foreach i in array array[3, 1, 5, 2, 4] loop
    fn := case when reqs[i] ->> 'activityType' = 'lesson' then 'settle_lesson' else 'settle_alarm_recital' end;
    perform pg_temp.call(fn, 'aaaaaaaa-0000-4000-8000-000000000008', '2026-12-10T22:00:00Z',
      jsonb_set(reqs[i], '{activitySessionId}', to_jsonb(replace(reqs[i] ->> 'activitySessionId', '77777777', '88888888'))) ||
      case when reqs[i] ? 'occurrence' then jsonb_build_object('occurrence', reqs[i] -> 'occurrence' || jsonb_build_object(
        'alarmId', '3f2b6c1e-8d4a-4f7b-9c2e-000000000008',
        'occurrenceId', private.alarm_occurrence_id('3f2b6c1e-8d4a-4f7b-9c2e-000000000008', (reqs[i] #>> '{occurrence,scheduledForUtc}')::timestamptz)))
      else '{}'::jsonb end,
      'order.b' || i);
  end loop;
end $$;

-- ── Rejections and recorded-only outcomes ────────────────
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-08T12:34:00Z',
  pg_temp.recital('66666666-0000-4000-8000-000000000001', '3f2b6c1e-8d4a-4f7b-9c2e-000000000006',
    null, '2026-12-08T12:34:00Z', '2026-12-08T12:34:00Z', kind => 'test'), 'x.test_alarm');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-08T12:34:00Z',
  jsonb_set(pg_temp.recital('66666666-0000-4000-8000-000000000002', '3f2b6c1e-8d4a-4f7b-9c2e-000000000006',
    '2026-12-08T12:30:00Z', '2026-12-08T12:34:00Z', '2026-12-08T12:34:00Z'),
    '{occurrence,occurrenceId}', to_jsonb('0b6f3c1e-1111-4a5b-8c6d-000000000099'::text)), 'x.forged_occurrence');
select pg_temp.call('settle_alarm_recital', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-08T17:31:00Z',
  pg_temp.recital('66666666-0000-4000-8000-000000000003', '3f2b6c1e-8d4a-4f7b-9c2e-000000000006',
    '2026-12-08T12:30:00Z', '2026-12-08T16:31:00Z', '2026-12-08T17:31:00Z'), 'x.outside_alarm_window');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-09T05:30:00Z',
  pg_temp.lesson('66666666-0000-4000-8000-000000000004', '2026-12-10T05:30:00Z', '2026-12-09T05:30:00Z'), 'x.future');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-09T05:30:00Z',
  pg_temp.lesson('66666666-0000-4000-8000-000000000005', '2026-12-09T07:30:00Z', '2026-12-09T07:30:00Z'), 'x.clock_two_hours_fast');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-09T05:40:00Z',
  pg_temp.lesson('66666666-0000-4000-8000-000000000006', '2026-12-09T05:40:00Z', '2026-12-09T05:40:00Z'), 'x.daily_cap');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-16T15:00:00Z',
  pg_temp.lesson('66666666-0000-4000-8000-000000000007', '2026-12-01T15:00:00Z', '2026-12-16T15:00:00Z'), 'x.outside_offline_window');
select pg_temp.call('settle_review', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T15:00:00Z',
  pg_temp.base('review', '66666666-0000-4000-8000-000000000008', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z', 'America/Chicago')
  || '{"passagePath": "rooted-in-the-word/unit-01/rom-5-8", "contentVersionRef": "rooted-in-the-word/unit-01@1", "edition": "engwebp",
       "wasScheduled": false, "completed": true, "recallScore": 0.88, "passed": true, "hintsUsed": 0}', 'x.unscheduled_review');
select pg_temp.call('settle_confession', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T15:00:00Z',
  pg_temp.base('confession', '66666666-0000-4000-8000-000000000009', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z', 'America/Chicago')
  || '{"passagePath": "rooted-in-the-word/unit-01/rom-5-8", "contentVersionRef": "rooted-in-the-word/unit-01@1", "locale": "en",
       "mode": "silent", "completed": false}', 'x.not_completed');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T15:00:00Z',
  jsonb_set(pg_temp.lesson('66666666-0000-4000-8000-00000000000a', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z'),
    '{passagePath}', '"rooted-in-the-word/unit-01/gen-1-1"'), 'x.unknown_content');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T15:00:00Z',
  pg_temp.lesson('66666666-0000-0000-8000-00000000000b', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z'), 'x.invalid_id');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T15:00:00Z',
  jsonb_set(pg_temp.lesson('66666666-0000-4000-8000-00000000000c', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z'),
    '{schemaVersion}', '"2.0.0"'), 'x.schema_unsupported');
select pg_temp.call('settle_lesson', null, '2026-12-10T15:00:00Z',
  pg_temp.lesson('66666666-0000-4000-8000-00000000000d', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z'), 'x.not_authenticated');
select pg_temp.call('settle_lesson', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T15:00:00Z',
  pg_temp.lesson('66666666-0000-4000-8000-00000000000e', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z', 'Mars/Olympus'),
  'x.invalid_zone_falls_back');
select pg_temp.call('set_time_zone', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T16:00:00Z',
  '{"timeZone": "Asia/Tokyo", "observedAtUtc": "2026-12-10T16:00:00Z"}', 'x.set_time_zone');
select pg_temp.call('get_streak', 'aaaaaaaa-0000-4000-8000-000000000006', '2026-12-10T16:00:00Z', null, 'x.get_streak');

-- ── Assertions ───────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  -- Worked example 1
  r := (select res from _r where label = 'we1.first');
  perform pg_temp.check(r ->> 'status' = 'settled' and (r ->> 'rewarded')::boolean, 'we1 first settles and rewards');
  perform pg_temp.check(r -> 'award' = '[{"source": "alarm_recital", "xp": 20, "energy": 20}]', 'we1 award 20/20');
  perform pg_temp.check((r #>> '{balances,xpTotal}')::int = 20 and (r #>> '{streak,current}')::int = 1, 'we1 xp 20 streak 1');
  r := (select res from _r where label = 'we1.retry');
  perform pg_temp.check((r ->> 'replayed')::boolean, 'we1 retry replayed');
  perform pg_temp.check(r -> 'award' = (select res -> 'award' from _r where label = 'we1.first'), 'we1 retry same award');
  perform pg_temp.check((r #>> '{balances,xpTotal}')::int = 20 and r -> 'milestones' = '[]', 'we1 retry pays nothing, no milestones');
  r := (select res from _r where label = 'we1.tampered');
  perform pg_temp.check(r ->> 'error' = 'session_conflict' and not (r ->> 'retryable')::boolean, 'we1 tampered body conflicts');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'we1.other_user') = 'session_conflict', 'we1 other user conflicts');

  -- Worked example 2
  r := (select res from _r where label = 'we2.monday_synced');
  perform pg_temp.check(r ->> 'localDate' = '2026-12-08' and (r ->> 'rewarded')::boolean, 'we2 credited to Monday');
  perform pg_temp.check(r #>> '{streak,status}' = 'at_risk' and (r #>> '{streak,current}')::int = 1, 'we2 at risk, streak 1');
  r := (select res from _r where label = 'we2.tuesday');
  perform pg_temp.check((r ->> 'rewarded')::boolean and (r #>> '{streak,current}')::int = 2
    and (r #>> '{balances,xpTotal}')::int = 40, 'we2 Tuesday rewarded, streak 2, xp 40');

  -- Worked example 3
  perform pg_temp.check((select (res #>> '{streak,current}')::int from _r where label = 'we3.monday_chicago') = 1, 'we3 Monday streak 1');
  r := (select res from _r where label = 'we3.tuesday_london');
  perform pg_temp.check(r ->> 'localDate' = '2026-12-09' and r ->> 'timeZone' = 'Europe/London'
    and (r #>> '{streak,current}')::int = 2, 'we3 London Tuesday, streak 2');
  r := (select res from _r where label = 'we3.late_monday_sync');
  perform pg_temp.check(r ->> 'localDate' = '2026-12-08', 'we3 late sync credited to Monday');
  perform pg_temp.check((select time_zone from public.users where id = 'aaaaaaaa-0000-4000-8000-000000000003') = 'Europe/London',
    'we3 stored zone stays London');

  -- Occurrence paid once
  perform pg_temp.check((select (res ->> 'rewarded')::boolean from _r where label = 'occ.phone'), 'occ phone rewarded');
  r := (select res from _r where label = 'occ.tablet');
  perform pg_temp.check(not (r ->> 'rewarded')::boolean and r ->> 'notRewardedReason' = 'already_rewarded_occurrence'
    and (r #>> '{balances,xpTotal}')::int = 20 and (r #>> '{streak,current}')::int = 1, 'occ tablet paid nothing');
  perform pg_temp.check((select res ->> 'notRewardedReason' from _r where label = 'occ.fail') = 'outcome_not_qualifying', 'occ failure recorded');
  perform pg_temp.check((select (res ->> 'rewarded')::boolean from _r where label = 'occ.pass_after_fail'), 'occ pass after failure earns once');
  perform pg_temp.check((select res ->> 'notRewardedReason' from _r where label = 'occ.fail_again') = 'outcome_not_qualifying', 'occ later failure');
  perform pg_temp.check((select count(*) from public.alarm_occurrences where user_id = 'aaaaaaaa-0000-4000-8000-000000000004') = 2
    and (select count(*) from public.alarm_occurrences where user_id = 'aaaaaaaa-0000-4000-8000-000000000004'
         and rewarded and outcome = 'recited_passed') = 2, 'occ one row per occurrence, best outcome kept, paid once each');

  -- Duplicate milestone
  perform pg_temp.check((select res -> 'milestones' from _r where label = 'ms.day7')
    @> '[{"kind": "streak_milestone", "value": 7}, {"kind": "growth_stage_up", "value": 1}]', 'ms day 7 milestones');
  perform pg_temp.check((select res -> 'milestones' from _r where label = 'ms.day4') = '[{"kind": "level_up", "value": 2}]', 'ms level 2 on day 4');
  perform pg_temp.check((select count(*) from _r, jsonb_array_elements(res -> 'milestones') m
    where label like 'ms.%' and m ->> 'kind' = 'streak_milestone') = 1, 'ms streak milestone reported once');
  perform pg_temp.check((select count(*) from _r, jsonb_array_elements(res -> 'milestones') m
    where label like 'ms.%' and m ->> 'kind' = 'level_up') = 1, 'ms level_up reported once');
  r := (select res from _r where label = 'ms.day7_replay');
  perform pg_temp.check((r ->> 'replayed')::boolean and r -> 'milestones' = '[]', 'ms replay repeats no milestone');
  perform pg_temp.check((r #>> '{balances,energy}')::int = 60 and (r #>> '{balances,xpTotal}')::int = 210, 'ms energy capped at 60, xp 210');

  -- Order independence
  perform pg_temp.check((select res -> 'balances' from _r where label = 'order.a5') = (select res -> 'balances' from _r where label = 'order.b4'),
    'order balances equal');
  perform pg_temp.check((select res -> 'streak' from _r where label = 'order.a5') = (select res -> 'streak' from _r where label = 'order.b4'),
    'order streak equal');
  perform pg_temp.check((select (res #>> '{streak,current}')::int from _r where label = 'order.a5') = 3
    and (select (res #>> '{balances,xpTotal}')::int from _r where label = 'order.a5') = 100, 'order streak 3, xp 100');

  -- Recorded only, and rejections
  r := (select res from _r where label = 'x.test_alarm');
  perform pg_temp.check(r ->> 'notRewardedReason' = 'test_alarm' and (r #>> '{balances,xpTotal}')::int = 0
    and (r #>> '{streak,activeDaysTotal}')::int = 0, 'test alarm counts for nothing');
  perform pg_temp.check(not exists (select 1 from public.alarm_occurrences o join public.activity_settlements a
    on a.occurrence_id = o.occurrence_id where a.activity_session_id = '66666666-0000-4000-8000-000000000001'),
    'test ring not stored as an occurrence');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'x.forged_occurrence') = 'occurrence_mismatch', 'forged occurrence');
  perform pg_temp.check((select res ->> 'notRewardedReason' from _r where label = 'x.outside_alarm_window') = 'outside_alarm_window', 'alarm window');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'x.future') = 'future_timestamp', 'future timestamp');
  perform pg_temp.check((select res ->> 'localDate' from _r where label = 'x.clock_two_hours_fast') = '2026-12-08', 'clock skew corrected');
  r := (select res from _r where label = 'x.daily_cap');
  perform pg_temp.check(r ->> 'notRewardedReason' = 'daily_cap_reached' and (r #>> '{streak,current}')::int >= 1, 'daily cap, still active');
  perform pg_temp.check((select res ->> 'notRewardedReason' from _r where label = 'x.outside_offline_window') = 'outside_offline_window', 'offline window');
  r := (select res from _r where label = 'x.unscheduled_review');
  perform pg_temp.check(r ->> 'notRewardedReason' = 'not_scheduled_review' and r #>> '{streak,status}' = 'active_today', 'unscheduled review qualifies');
  perform pg_temp.check((select res ->> 'notRewardedReason' from _r where label = 'x.not_completed') = 'not_completed', 'not completed');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'x.unknown_content') = 'unknown_content', 'unknown content');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'x.invalid_id') = 'invalid_id', 'invalid id');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'x.schema_unsupported') = 'schema_unsupported', 'schema unsupported');
  r := (select res from _r where label = 'x.not_authenticated');
  perform pg_temp.check(r ->> 'error' = 'not_authenticated' and (r ->> 'retryable')::boolean, 'not authenticated is retryable');
  r := (select res from _r where label = 'x.invalid_zone_falls_back');
  perform pg_temp.check(r ->> 'status' = 'settled' and r ->> 'timeZone' = 'America/Chicago', 'invalid zone falls back to the stored zone');
  perform pg_temp.check((select res from _r where label = 'x.get_streak') = (select res from _r where label = 'x.set_time_zone')
    and (select res ->> 'status' from _r where label = 'x.get_streak') = 'at_risk', 'get_streak as of now in Tokyo');
  r := (select res from _r where label = 'x.set_time_zone');
  perform pg_temp.check(r ->> 'asOfLocalDate' = '2026-12-11'
    and (select time_zone from public.users where id = 'aaaaaaaa-0000-4000-8000-000000000006') = 'Asia/Tokyo', 'set_time_zone');

  -- Invariant 5: balances equal the ledger, for every test user.
  perform pg_temp.check(not exists (
    select 1 from public.user_balances b
    left join (select user_id, sum(xp) as xp, sum(energy) as energy from public.reward_events group by user_id) l using (user_id)
    where b.xp_total <> coalesce(l.xp, 0) or b.energy <> coalesce(l.energy, 0)), 'balances equal the ledger');

  -- No settlement-owned write happened for a rejected request.
  perform pg_temp.check(not exists (select 1 from public.activity_settlements a join _r on _r.res ->> 'status' = 'rejected'
    and a.activity_session_id::text = _r.res ->> 'activitySessionId' and a.user_id = 'aaaaaaaa-0000-4000-8000-000000000006'),
    'rejected requests leave no settlement row');
end $$;

-- ── RLS: clients read their own rows and write nothing settlement owns ─
do $$
declare
  n integer;
begin
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated"}', true);
  set local role authenticated;
  select count(*) into n from public.activity_settlements;
  perform pg_temp.check(n = 1, 'user 1 sees only their own settlement');
  select count(*) into n from public.reward_events;
  perform pg_temp.check(n = 1, 'user 1 sees only their own ledger');
  select count(*) into n from public.alarm_insight_summary;
  perform pg_temp.check(n = 1, 'user 1 sees only their own insights');
  begin
    insert into public.user_balances (user_id, xp_total) values ('aaaaaaaa-0000-4000-8000-000000000001', 9999);
    raise exception 'FAIL: client wrote user_balances';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.users set time_zone = 'Asia/Tokyo' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    raise exception 'FAIL: client wrote users.time_zone';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.streak_state set current_streak = 99;
    raise exception 'FAIL: client wrote streak_state';
  exception when insufficient_privilege then null;
  end;
  -- The current app's profile update still works.
  update public.users set display_name = 'Test' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
  reset role;
end $$;

-- Reaching this statement means every check above passed. Insights stay within 0..1.
select jsonb_build_object(
  'all_checks_passed', true,
  'calls_recorded', (select count(*) from _r),
  'insights_rate_bounded', (select bool_and(recital_success_rate between 0 and 1)
     from (select (count(*) filter (where outcome = 'recited_passed'))::float
            / nullif(count(*) filter (where outcome in ('recited_passed','recited_failed')), 0) as recital_success_rate
           from public.alarm_occurrences group by user_id) s)) as result;

rollback;
