-- SQL tests for migration 028 (weekly verse goal, settlement 1.9.0), through the public RPCs as the
-- `authenticated` role. ONE transaction, BEGIN ... ROLLBACK: test data never commits, even on the
-- NEW project. Send the file whole. Any failure raises "FAIL: ...".
--
-- November 2026: the 2nd, 9th, 16th and 23rd are Mondays. America/Chicago is UTC-6 (from Nov 1),
-- Asia/Tokyo is UTC+9. Times below are UTC.

begin;

create function pg_temp.call(fn text, uid uuid, at_utc text, req jsonb default null)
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

-- Settles a review of `passage` at `at_utc` in `tz`; returns the passages it first mastered.
create function pg_temp.review(uid uuid, passage text, at_utc text, tz text, score numeric default 0.95)
returns jsonb
language plpgsql
as $$
declare
  r jsonb;
begin
  r := pg_temp.call('settle_review', uid, at_utc, jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', 'review', 'activitySessionId', gen_random_uuid(),
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000028',
    'startedAtUtc', at_utc, 'completedAtUtc', at_utc, 'deviceTimeZone', tz,
    'clientCreatedAtUtc', at_utc, 'clientSentAtUtc', at_utc, 'appVersion', '2.0.0',
    'passagePath', 'rooted-in-the-word/unit-01/' || passage, 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'wasScheduled', true, 'completed', true,
    'recallScore', score, 'passed', score >= 0.85, 'hintsUsed', 0));
  perform pg_temp.check(r ->> 'status' = 'settled', passage || ' at ' || at_utc || ' settled: ' || r::text);
  return coalesce((select jsonb_agg(split_part(m ->> 'value', '/', 3)) from jsonb_array_elements(r -> 'milestones') m
                   where m ->> 'kind' = 'verse_mastered'), '[]'::jsonb);
end;
$$;

-- Asserts get_home_state().weeklyGoal exactly.
create function pg_temp.expect(uid uuid, at_utc text, goal integer, mastered integer, week_start text, what text)
returns void
language plpgsql
as $$
declare
  got jsonb := pg_temp.call('get_home_state', uid, at_utc) -> 'weeklyGoal';
begin
  perform pg_temp.check(got = jsonb_build_object('goal', goal, 'masteredThisWeek', mastered, 'weekStart', week_start),
    what || ': ' || coalesce(got::text, 'missing'));
end;
$$;

insert into auth.users (id, aud, role, email)
select ('eeeeeeee-0000-4000-8000-00000000280' || n)::uuid, 'authenticated', 'authenticated',
       'weekly-goal-' || n || '@example.invalid'
from generate_series(1, 3) as n;

do $$
declare
  chi uuid := 'eeeeeeee-0000-4000-8000-000000002801';
  tokyo uuid := 'eeeeeeee-0000-4000-8000-000000002802';
  other uuid := 'eeeeeeee-0000-4000-8000-000000002803';
  c text := 'America/Chicago';
  j text := 'Asia/Tokyo';
  r jsonb;
  bad jsonb;
  failed text;
  seen integer;
begin
  -- No goal set: null, never a default. Progress and the week are still returned.
  perform pg_temp.expect(chi, '2026-11-04T18:00:00Z', null, 0, '2026-11-02', 'a new user');

  -- Week boundary. Mastered on Sunday Nov 8 at 23:30 in Chicago (already Monday in UTC).
  perform pg_temp.check(pg_temp.review(chi, 'jhn-3-16', '2026-11-06T18:00:00Z', c) = '[]', 'one success day is not mastery');
  perform pg_temp.expect(chi, '2026-11-06T18:01:00Z', null, 0, '2026-11-02', 'a passage only practised');
  perform pg_temp.expect(chi, '2026-11-08T15:31:00Z', null, 0, '2026-11-02', 'Sunday in Chicago when it is Monday in Tokyo');
  perform pg_temp.review(chi, 'lam-3-22-23', '2026-11-08T18:00:00Z', c);
  perform pg_temp.check(pg_temp.review(chi, 'jhn-3-16', '2026-11-09T05:30:00Z', c) = '["jhn-3-16"]', 'mastered on Sunday night');
  perform pg_temp.expect(chi, '2026-11-09T05:59:00Z', null, 1, '2026-11-02', 'Sunday 23:59 is still that week');
  perform pg_temp.expect(chi, '2026-11-09T06:00:00Z', null, 0, '2026-11-09', 'Monday 00:00 starts a new week');

  -- A passage of several verses (Lamentations 3:22-23) counts as one, on Monday at 00:05.
  perform pg_temp.check(pg_temp.review(chi, 'lam-3-22-23', '2026-11-09T06:05:00Z', c) = '["lam-3-22-23"]', 'mastered on Monday');
  perform pg_temp.expect(chi, '2026-11-09T06:06:00Z', null, 1, '2026-11-09', 'two verses, one passage');

  -- Another time zone: the instant is Sunday in Chicago but Monday in Tokyo.
  perform pg_temp.review(tokyo, 'jhn-3-16', '2026-11-06T03:00:00Z', j);
  perform pg_temp.expect(tokyo, '2026-11-08T14:59:00Z', null, 0, '2026-11-02', 'Sunday 23:59 in Tokyo');
  perform pg_temp.check(pg_temp.review(tokyo, 'jhn-3-16', '2026-11-08T15:30:00Z', j) = '["jhn-3-16"]', 'mastered on Monday in Tokyo');
  perform pg_temp.expect(tokyo, '2026-11-08T15:31:00Z', null, 1, '2026-11-09', 'Monday 00:31 in Tokyo');

  -- Repeats: a weak recall never lowers the week; mastering again never adds to it.
  perform pg_temp.check(pg_temp.review(chi, 'lam-3-22-23', '2026-11-10T18:00:00Z', c, 0.2) = '[]', 'a weak recall');
  perform pg_temp.expect(chi, '2026-11-10T18:01:00Z', null, 1, '2026-11-09', 'after a weak recall');
  perform pg_temp.review(chi, 'lam-3-22-23', '2026-11-11T18:00:00Z', c);
  perform pg_temp.review(chi, 'lam-3-22-23', '2026-11-12T18:00:00Z', c);
  perform pg_temp.review(chi, 'jhn-3-16', '2026-11-11T19:00:00Z', c);
  perform pg_temp.review(chi, 'jhn-3-16', '2026-11-12T19:00:00Z', c);
  perform pg_temp.expect(chi, '2026-11-12T19:01:00Z', null, 1, '2026-11-09', 'relearning and last week''s passage add nothing');

  -- Choosing and changing the goal. Progress doesn't depend on it.
  foreach seen in array array[1, 3, 5, 7] loop
    r := pg_temp.call('set_weekly_verse_goal', chi, '2026-11-12T19:02:00Z', jsonb_build_object('goal', seen));
    perform pg_temp.check(r = jsonb_build_object('status', 'saved', 'weeklyGoal',
      jsonb_build_object('goal', seen, 'masteredThisWeek', 1, 'weekStart', '2026-11-09')), 'goal ' || seen || ': ' || r::text);
  end loop;
  perform pg_temp.expect(chi, '2026-11-12T19:03:00Z', 7, 1, '2026-11-09', 'the saved goal');

  -- Anything else is refused and changes nothing.
  foreach bad in array array['{"goal": 2}', '{"goal": 0}', '{"goal": -1}', '{"goal": 3.5}', '{"goal": 1e30}', '{"goal": "3"}',
    '{"goal": null}', '{"goal": [3]}', '{}', '[]', '3', 'null']::jsonb[] loop
    r := pg_temp.call('set_weekly_verse_goal', chi, '2026-11-12T19:04:00Z', bad);
    perform pg_temp.check(r = '{"status": "rejected", "error": "invalid_goal"}', 'refused ' || bad::text || ': ' || r::text);
  end loop;
  perform pg_temp.expect(chi, '2026-11-12T19:05:00Z', 7, 1, '2026-11-09', 'unchanged after refusals');

  -- Another user sees only their own goal and progress.
  perform pg_temp.expect(other, '2026-11-12T19:06:00Z', null, 0, '2026-11-09', 'another user');
  perform pg_temp.call('set_weekly_verse_goal', other, '2026-11-12T19:07:00Z', '{"goal": 3, "userId": "eeeeeeee-0000-4000-8000-000000002801"}');
  perform pg_temp.expect(other, '2026-11-12T19:08:00Z', 3, 0, '2026-11-09', 'their own goal');
  perform pg_temp.expect(chi, '2026-11-12T19:08:00Z', 7, 1, '2026-11-09', 'nobody else''s goal moved');
  perform pg_temp.expect(tokyo, '2026-11-12T19:08:00Z', null, 1, '2026-11-09', 'still not chosen');
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into seen from public.users u where u.weekly_verse_goal is not null;
  execute 'reset role';
  perform pg_temp.check(seen = 1, 'RLS: only their own row is readable, saw ' || seen);

  -- Clients can't write the column directly, on their own row or a new one.
  foreach failed in array array[
    format('update public.users set weekly_verse_goal = 5 where id = %L', other),
    format('insert into public.users (id, weekly_verse_goal) values (%L, 5)', gen_random_uuid())] loop
    begin
      execute 'set local role authenticated';
      execute failed;
      raise exception 'FAIL: allowed: %', failed;
    exception when insufficient_privilege then
      execute 'reset role';
    end;
  end loop;
  perform pg_temp.expect(other, '2026-11-12T19:09:00Z', 3, 0, '2026-11-09', 'unchanged after direct writes');

  -- Signed out: refused by the function, and anon can't call it at all.
  r := pg_temp.call('set_weekly_verse_goal', null, '2026-11-12T19:10:00Z', '{"goal": 3}');
  perform pg_temp.check(r = '{"status": "rejected", "error": "not_authenticated"}', 'signed out: ' || r::text);
  perform pg_temp.check(not has_function_privilege('anon', 'public.set_weekly_verse_goal(jsonb)', 'execute'), 'anon: public wrapper');
  perform pg_temp.check(not has_function_privilege('anon', 'private.set_weekly_verse_goal(jsonb)', 'execute'), 'anon: private body');
  perform pg_temp.check(not has_function_privilege('authenticated', 'private.weekly_goal(uuid, date)', 'execute'), 'the helper is internal');
  perform pg_temp.check(not has_function_privilege('anon', 'private.get_home_state()', 'execute'), 'anon: home state');
  perform pg_temp.check((select bool_and(p.proconfig @> array['search_path=""']) from pg_proc p
    where p.proname in ('weekly_goal', 'set_weekly_verse_goal', 'get_home_state')), 'search_path is pinned');

  -- Retention (a success 14 or more days later) is not a first mastery.
  perform pg_temp.review(chi, 'jhn-3-16', '2026-11-27T18:00:00Z', c);
  perform pg_temp.check((select count(*) from public.reward_events e
    where e.user_id = chi and e.source = 'retention_confirmed') = 1, 'retention was confirmed');
  perform pg_temp.expect(chi, '2026-11-27T18:01:00Z', 7, 0, '2026-11-23', 'retention does not count');

  -- Everything 026 returned is still there.
  perform pg_temp.check(pg_temp.call('get_home_state', chi, '2026-11-27T18:02:00Z') ?& array['serverNowUtc', 'balances',
    'streak', 'activeRun', 'activeRunState', 'nextStart', 'story', 'today', 'journey', 'weeklyGoal'], 'all HomeState keys present');
end;
$$;

select jsonb_build_object('all_checks_passed', true) as result;

rollback;
