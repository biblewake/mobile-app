-- SQL tests for migration 022 (get_learning_history, settlement 1.6.0), through the public RPCs
-- as the `authenticated` role. ONE transaction, BEGIN ... ROLLBACK: test data never commits, even on
-- the NEW project. Send the file whole. Any failure raises "FAIL: ...". The entry key lists are the
-- same as ENTRY_KEYS in lib/learn/history.test.mjs (checked there).

begin;

create temp table _r (label text primary key, res jsonb, err text);

-- Calls an RPC as a user (or signed out when uid is null) at a server time; records the result or
-- the error's message.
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
  begin
    execute format('select public.%I($1)', fn) into r using req;
    execute 'reset role';
    insert into _r values (label, r, null);
  exception when others then
    execute 'reset role';
    insert into _r values (label, null, sqlerrm);
  end;
  return r;
end;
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

create function pg_temp.base(kind text, sid uuid, at_utc text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', kind, 'activitySessionId', sid,
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000022',
    'startedAtUtc', at_utc, 'completedAtUtc', at_utc, 'deviceTimeZone', 'UTC',
    'clientCreatedAtUtc', at_utc, 'clientSentAtUtc', at_utc, 'appVersion', '2.0.0');
$$;

create function pg_temp.recital(sid uuid, alarm uuid, scheduled text, at_utc text, kind text default 'scheduled')
returns jsonb
language sql
as $$
  select pg_temp.base('alarm_recital', sid, at_utc) || jsonb_build_object(
    'occurrence', jsonb_build_object(
      'occurrenceId', case when kind = 'scheduled' then private.alarm_occurrence_id(alarm, scheduled::timestamptz) else gen_random_uuid() end,
      'alarmId', alarm, 'scheduledForUtc', case when kind = 'scheduled' then scheduled end, 'kind', kind, 'snoozeCount', 2),
    'mode', 'memory', 'outcome', 'recited_passed',
    'scripture', jsonb_build_object('passagePath', 'rooted-in-the-word/unit-01/jhn-3-16',
      'contentVersionRef', 'rooted-in-the-word/unit-01@1', 'ref', jsonb_build_object('book', 'JHN', 'chapter', 3, 'verse', 16),
      'edition', 'engwebp'),
    'evidence', jsonb_build_object('method', 'typed', 'score', 0.875, 'passMark', 0.85, 'scoredOffline', true,
      'attempts', 3, 'hintsUsed', 0, 'scoringVersion', '1.0.0'));
$$;

insert into auth.users (id, aud, role, email)
select ('cccccccc-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'authenticated', 'authenticated',
       'history-test-' || n || '@example.invalid'
from generate_series(1, 2) as n;

-- User 1: a lesson, a review, a scheduled recital, a test-ring recital and a confession (not history).
select pg_temp.call('settle_lesson', 'cccccccc-0000-4000-8000-000000000001', '2026-12-01T15:00:01Z',
  pg_temp.base('lesson', 'cccccccc-1111-4000-8000-000000000001', '2026-12-01T15:00:00Z') || jsonb_build_object(
    'passagePath', 'rooted-in-the-word/unit-01/jhn-3-16', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 8, 'exercisesTotal', 8, 'hintsUsed', 3,
    'unaidedRecallScore', 0.95), 's.lesson');
select pg_temp.call('settle_review', 'cccccccc-0000-4000-8000-000000000001', '2026-12-02T15:00:01Z',
  pg_temp.base('review', 'cccccccc-1111-4000-8000-000000000002', '2026-12-02T15:00:00Z') || jsonb_build_object(
    'passagePath', 'rooted-in-the-word/unit-01/rom-5-8', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'wasScheduled', true, 'completed', true, 'recallScore', null, 'passed', false, 'hintsUsed', 1),
  's.review');
select pg_temp.call('settle_alarm_recital', 'cccccccc-0000-4000-8000-000000000001', '2026-12-03T06:34:01Z',
  pg_temp.recital('cccccccc-1111-4000-8000-000000000003', 'cccccccc-2222-4000-8000-000000000001',
    '2026-12-03T06:30:00Z', '2026-12-03T06:34:00Z'), 's.alarm');
select pg_temp.call('settle_alarm_recital', 'cccccccc-0000-4000-8000-000000000001', '2026-12-03T07:00:01Z',
  pg_temp.recital('cccccccc-1111-4000-8000-000000000004', 'cccccccc-2222-4000-8000-000000000001',
    null, '2026-12-03T07:00:00Z', 'test'), 's.test_ring');
select pg_temp.call('settle_confession', 'cccccccc-0000-4000-8000-000000000001', '2026-12-03T08:00:01Z',
  pg_temp.base('confession', 'cccccccc-1111-4000-8000-000000000005', '2026-12-03T08:00:00Z') || jsonb_build_object(
    'passagePath', 'rooted-in-the-word/unit-01/jhn-3-16', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'locale', 'en', 'mode', 'spoken', 'completed', true), 's.confession');
-- User 2: one lesson.
select pg_temp.call('settle_lesson', 'cccccccc-0000-4000-8000-000000000002', '2026-12-01T09:00:01Z',
  pg_temp.base('lesson', 'cccccccc-1111-4000-8000-000000000006', '2026-12-01T09:00:00Z') || jsonb_build_object(
    'passagePath', 'rooted-in-the-word/unit-01/1jn-4-19', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 8, 'exercisesTotal', 8, 'hintsUsed', 0,
    'unaidedRecallScore', null), 'u2.lesson');

-- Reads.
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{}', 'h.all');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000002', '2026-12-04T00:00:00Z', '{}', 'h.user2');
select pg_temp.call('get_learning_history', null, '2026-12-04T00:00:00Z', '{}', 'h.anon');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{"limit": 0}', 'h.limit0');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{"limit": "x"}', 'h.limitx');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{"limit": 1.5}', 'h.limitfrac');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{"after": "garbage"}', 'h.badcursor');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{"after": 5}', 'h.numcursor');
select pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z', '{"limit": 9999}', 'h.bigLimit');

do $$
declare
  r jsonb;
  e jsonb;
  page jsonb;
  cursor_text text;
  collected jsonb := '[]'::jsonb;
  pages integer := 0;
  keys jsonb := jsonb_build_object(
    'lesson', '["activitySessionId","activityType","completed","edition","localDate","passagePath","unaidedRecallScore"]'::jsonb,
    'review', '["activitySessionId","activityType","completed","edition","localDate","passagePath","passed","recallScore"]'::jsonb,
    'alarm_recital', '["activitySessionId","activityType","evidence","localDate","mode","occurrence","outcome","scripture"]'::jsonb);
  nested jsonb := jsonb_build_object(
    'occurrence', '["kind"]'::jsonb,
    'scripture', '["edition","passagePath"]'::jsonb,
    'evidence', '["hintsUsed","method","score"]'::jsonb);
  settlements_before bigint := (select count(*) from public.activity_settlements);
begin
  perform pg_temp.check(not exists (select 1 from _r where label like 's.%' and res ->> 'status' <> 'settled'), 'all settled');

  r := (select res from _r where label = 'h.all');
  perform pg_temp.check(jsonb_array_length(r -> 'entries') = 4, 'four entries: lesson, review, recital, test ring; no confession');
  perform pg_temp.check((select jsonb_agg(x ->> 'activitySessionId' order by o) from jsonb_array_elements(r -> 'entries') with ordinality as t(x, o))
    = '["cccccccc-1111-4000-8000-000000000001","cccccccc-1111-4000-8000-000000000002","cccccccc-1111-4000-8000-000000000003","cccccccc-1111-4000-8000-000000000004"]',
    'oldest first');
  perform pg_temp.check(r -> 'nextCursor' = 'null'::jsonb and r ->> 'serverNowUtc' = '2026-12-04T00:00:00.000Z', 'one page; server clock');

  -- Exactly the projected keys, top level and nested.
  for e in select jsonb_array_elements(r -> 'entries') loop
    perform pg_temp.check((select jsonb_agg(k order by k) from jsonb_object_keys(e) k) = keys -> (e ->> 'activityType'),
      'entry keys for ' || (e ->> 'activityType'));
    if e ->> 'activityType' = 'alarm_recital' then
      perform pg_temp.check((select jsonb_agg(k order by k) from jsonb_object_keys(e -> 'occurrence') k) = nested -> 'occurrence', 'occurrence keys');
      perform pg_temp.check((select jsonb_agg(k order by k) from jsonb_object_keys(e -> 'scripture') k) = nested -> 'scripture', 'scripture keys');
      perform pg_temp.check((select jsonb_agg(k order by k) from jsonb_object_keys(e -> 'evidence') k) = nested -> 'evidence', 'evidence keys');
    end if;
  end loop;

  -- Values copied from the requests.
  e := r -> 'entries' -> 0;
  perform pg_temp.check(e = '{"activitySessionId": "cccccccc-1111-4000-8000-000000000001", "activityType": "lesson",
    "localDate": "2026-12-01", "passagePath": "rooted-in-the-word/unit-01/jhn-3-16", "edition": "engwebp",
    "completed": true, "unaidedRecallScore": 0.95}'::jsonb, 'lesson entry');
  e := r -> 'entries' -> 1;
  perform pg_temp.check(e ->> 'activityType' = 'review' and e -> 'recallScore' = 'null'::jsonb and e -> 'passed' = 'false'::jsonb
    and e ->> 'passagePath' = 'rooted-in-the-word/unit-01/rom-5-8', 'review entry with a null score');
  e := r -> 'entries' -> 2;
  perform pg_temp.check(e = '{"activitySessionId": "cccccccc-1111-4000-8000-000000000003", "activityType": "alarm_recital",
    "localDate": "2026-12-03", "occurrence": {"kind": "scheduled"}, "mode": "memory", "outcome": "recited_passed",
    "scripture": {"passagePath": "rooted-in-the-word/unit-01/jhn-3-16", "edition": "engwebp"},
    "evidence": {"method": "typed", "score": 0.875, "hintsUsed": 0}}'::jsonb, 'recital entry');
  perform pg_temp.check((r -> 'entries' -> 3) #>> '{occurrence,kind}' = 'test', 'test ring included; the client drops it');

  -- Paging with limit 1 visits the same four entries, in order, then stops.
  cursor_text := null;
  loop
    page := pg_temp.call('get_learning_history', 'cccccccc-0000-4000-8000-000000000001', '2026-12-04T00:00:00Z',
      jsonb_build_object('limit', 1, 'after', cursor_text), 'page.' || pages);
    pages := pages + 1;
    perform pg_temp.check(jsonb_array_length(page -> 'entries') <= 1, 'page size 1');
    collected := collected || (page -> 'entries');
    exit when page -> 'nextCursor' = 'null'::jsonb or pages > 10;
    cursor_text := page ->> 'nextCursor';
  end loop;
  perform pg_temp.check(collected = r -> 'entries', 'paging returns the same entries in order');
  perform pg_temp.check(pages = 4, 'four pages of one');

  -- Other users, signed out, and bad requests.
  r := (select res from _r where label = 'h.user2');
  perform pg_temp.check(jsonb_array_length(r -> 'entries') = 1
    and r #>> '{entries,0,passagePath}' = 'rooted-in-the-word/unit-01/1jn-4-19'
    and r #> '{entries,0,unaidedRecallScore}' = 'null'::jsonb, 'user 2 sees only their own');
  perform pg_temp.check((select err from _r where label = 'h.anon') like '%permission denied%'
    or (select err from _r where label = 'h.anon') = 'not_authenticated', 'signed out is refused');
  perform pg_temp.check((select bool_and(err = 'invalid_request') from _r where label in ('h.limit0', 'h.limitx', 'h.limitfrac', 'h.badcursor', 'h.numcursor')),
    'bad limits and cursors are invalid_request');
  perform pg_temp.check(jsonb_array_length((select res from _r where label = 'h.bigLimit') -> 'entries') = 4, 'a big limit is capped, not refused');

  -- Read-only.
  perform pg_temp.check((select count(*) from public.activity_settlements) = settlements_before, 'reads write nothing');
end $$;

-- The anon role can't call it at all.
do $$
begin
  perform pg_temp.check(not has_function_privilege('anon', 'public.get_learning_history(jsonb)', 'execute'), 'anon has no execute');
  perform pg_temp.check(has_function_privilege('authenticated', 'public.get_learning_history(jsonb)', 'execute'), 'authenticated can execute');
end $$;

-- The index serves a user's history.
create temp table _plan (line text);
do $$
declare
  l text;
begin
  set local enable_seqscan = off;
  for l in execute 'explain select s.activity_session_id from public.activity_settlements s
      where s.user_id = ''cccccccc-0000-4000-8000-000000000001'' and s.passage_path is not null
        and s.activity_type in (''lesson'', ''review'', ''alarm_recital'')
      order by s.completed_at, s.activity_session_id limit 501' loop
    insert into _plan values (l);
  end loop;
  perform pg_temp.check(exists (select 1 from _plan where line like '%activity_settlements_learning_history_idx%'), 'the history index is used');
end $$;

select jsonb_build_object(
  'all_checks_passed', true,
  'calls_recorded', (select count(*) from _r),
  'plan', (select jsonb_agg(line) from _plan)) as result;

rollback;
