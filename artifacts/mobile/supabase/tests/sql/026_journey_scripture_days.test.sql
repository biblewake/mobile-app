-- SQL tests for migration 026 (Journey by Scripture-active days, settlement 1.8.0, D-031), through
-- the public RPCs as the `authenticated` role. ONE transaction, BEGIN ... ROLLBACK: test data never
-- commits, even on the NEW project. Send the file whole. Any failure raises "FAIL: ...".
-- Recall scores stay below 0.9 so no mastery bonus mixes in (021 tests those).

begin;

create temp table _r (label text primary key, res jsonb, err text);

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
    if req is null then
      execute format('select public.%I()', fn) into r;
    else
      execute format('select public.%I($1)', fn) into r using req;
    end if;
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

-- A completed lesson on a local date (UTC), sent at `sent`.
create function pg_temp.lesson(sid uuid, day text, sent text default null)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', 'lesson', 'activitySessionId', sid,
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000026',
    'startedAtUtc', day || 'T12:00:00Z', 'completedAtUtc', day || 'T12:00:00Z', 'deviceTimeZone', 'UTC',
    'clientCreatedAtUtc', day || 'T12:00:00Z', 'clientSentAtUtc', coalesce(sent, day || 'T12:00:00Z'), 'appVersion', '2.0.0',
    'passagePath', 'rooted-in-the-word/unit-01/1jn-4-19', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 6, 'exercisesTotal', 6,
    'hintsUsed', 0, 'unaidedRecallScore', 0.88);
$$;

-- Settles a lesson for `uid` on day 2026-11-<n> and returns the journey milestones it reached.
create function pg_temp.day(uid uuid, n integer, label text)
returns jsonb
language plpgsql
as $$
declare
  d text := to_char(date '2026-11-01' + (n - 1), 'YYYY-MM-DD');
  r jsonb;
begin
  r := pg_temp.call('settle_lesson', uid, d || 'T12:00:01Z', pg_temp.lesson(gen_random_uuid(), d), label);
  perform pg_temp.check(r ->> 'status' = 'settled', label || ' settled: ' || coalesce(r::text, 'null'));
  return coalesce((select jsonb_agg(m ->> 'value') from jsonb_array_elements(r -> 'milestones') m
                   where m ->> 'kind' = 'journey_milestone'), '[]'::jsonb);
end;
$$;

insert into auth.users (id, aud, role, email)
select ('dddddddd-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'authenticated', 'authenticated',
       'journey-test-' || n || '@example.invalid'
from generate_series(1, 4) as n;

do $$
declare
  u1 uuid := 'dddddddd-0000-4000-8000-000000000001';
  u2 uuid := 'dddddddd-0000-4000-8000-000000000002';
  u3 uuid := 'dddddddd-0000-4000-8000-000000000003';
  r jsonb;
  j jsonb;
  got jsonb;
  third jsonb;
  i integer;
begin
  -- The config: the Ark chapter, 3 + 4 + 7 days, one collectible each.
  perform pg_temp.check((select jsonb_agg(jsonb_build_array(milestone, region_key, required_days, release, reward_item_id) order by position)
                         from public.journey_milestones)
    = '[["signs_of_hope","ark",3,"R1","collectible.leaf"],["land_in_sight","ark",4,"R1","collectible.white-feather"],["place_to_rest","ark",7,"R1","collectible.golden-drop"]]',
    'journey config');

  -- A new user: nothing done, the first milestone is current; First Shore and Olive Grove wait for their release.
  j := pg_temp.call('get_journey', u1, '2026-11-01T00:00:00Z', null, 'u1.journey.0');
  perform pg_temp.check((j ->> 'activeDaysTotal')::int = 0 and j ->> 'current' = 'signs_of_hope', 'new user: current milestone');
  perform pg_temp.check((select jsonb_agg(c ->> 'state' order by (c ->> 'position')::int) from jsonb_array_elements(j -> 'chapters') c)
    = '["current","locked_release","locked_release"]', 'new user: chapter states');
  perform pg_temp.check(j #> '{chapters,0,milestones,0}' = '{"milestone":"signs_of_hope","position":1,"titleKey":"journey.milestone.signs_of_hope.title","released":true,"daysRequired":3,"daysDone":0,"reachedAtUtc":null,"rewardItemId":"collectible.leaf","storyTemplateId":null}',
    'new user: first milestone entry');
  perform pg_temp.check(j ->> 'serverNowUtc' = '2026-11-01T00:00:00.000Z', 'server clock');
  r := pg_temp.call('get_home_state', u1, '2026-11-01T00:00:00Z', null, 'u1.home.0');
  perform pg_temp.check(r -> 'journey' = '{"chapter":"ark","milestone":"signs_of_hope","titleKey":"journey.milestone.signs_of_hope.title","daysDone":0,"daysRequired":3,"allReached":false}',
    'new user: home journey');
  perform pg_temp.check(r ? 'nextStart' and r ? 'activeRun' and r ? 'story' and r ? 'today', 'the old home fields stay');

  -- Days 1 and 2 count toward 3; the same day twice is one day; the third day reaches it, once.
  perform pg_temp.check(pg_temp.day(u1, 1, 'u1.d1') = '[]', 'day 1: nothing yet');
  r := pg_temp.call('settle_lesson', u1, '2026-11-01T18:00:01Z', pg_temp.lesson(gen_random_uuid(), '2026-11-01', '2026-11-01T18:00:00Z'), 'u1.d1.again');
  perform pg_temp.check(r ->> 'status' = 'settled', 'second lesson on day 1');
  perform pg_temp.check(pg_temp.day(u1, 2, 'u1.d2') = '[]', 'day 2: nothing yet');
  r := pg_temp.call('get_home_state', u1, '2026-11-02T13:00:00Z', null, 'u1.home.2');
  perform pg_temp.check((r #>> '{journey,daysDone}')::int = 2, 'two days done, not three (same day counted once)');
  perform pg_temp.check(pg_temp.day(u1, 3, 'u1.d3') = '["signs_of_hope"]', 'day 3 reaches Signs of hope');
  third := (select res from _r where label = 'u1.d3');
  perform pg_temp.check(exists (select 1 from public.user_journey_milestones m
      where m.user_id = u1 and m.milestone = 'signs_of_hope' and m.reward_item_id = 'collectible.leaf'
        and m.active_days = 3 and m.local_date = '2026-11-03'
        and m.settlement_session_id::text = third ->> 'activitySessionId'), 'awarded with its reward, before any screen');

  -- A replay of the third day's lesson pays nothing again.
  r := pg_temp.call('settle_lesson', u1, '2026-11-05T00:00:00Z',
    jsonb_set((select request from public.activity_settlements where activity_session_id::text = third ->> 'activitySessionId'),
              '{clientSentAtUtc}', '"2026-11-05T00:00:00Z"'), 'u1.d3.replay');
  perform pg_temp.check((r ->> 'replayed')::boolean and r -> 'milestones' = '[]', 'replay: no milestone');
  perform pg_temp.check((select count(*) from public.user_journey_milestones where user_id = u1) = 1, 'one row after the replay');

  -- Home now shows the next step from zero; days 4 to 7 reach Land in sight.
  r := pg_temp.call('get_home_state', u1, '2026-11-03T13:00:00Z', null, 'u1.home.3');
  perform pg_temp.check(r -> 'journey' = '{"chapter":"ark","milestone":"land_in_sight","titleKey":"journey.milestone.land_in_sight.title","daysDone":0,"daysRequired":4,"allReached":false}',
    'home after Signs of hope');
  for i in 4 .. 6 loop
    perform pg_temp.check(pg_temp.day(u1, i, 'u1.d' || i) = '[]', 'day ' || i || ': nothing');
  end loop;
  perform pg_temp.check(pg_temp.day(u1, 7, 'u1.d7') = '["land_in_sight"]', 'day 7 reaches Land in sight');
  for i in 8 .. 13 loop
    perform pg_temp.check(pg_temp.day(u1, i, 'u1.d' || i) = '[]', 'day ' || i || ': nothing');
  end loop;
  perform pg_temp.check(pg_temp.day(u1, 14, 'u1.d14') = '["place_to_rest"]', 'day 14 reaches A place to rest');
  perform pg_temp.check(pg_temp.day(u1, 15, 'u1.d15') = '[]', 'nothing after the last milestone');

  j := pg_temp.call('get_journey', u1, '2026-11-15T13:00:00Z', null, 'u1.journey.15');
  perform pg_temp.check(j -> 'current' = 'null' and (j ->> 'activeDaysTotal')::int = 15, 'all reached');
  perform pg_temp.check(j #>> '{chapters,0,state}' = 'completed', 'the Ark chapter is completed');
  perform pg_temp.check((select bool_and(m ->> 'reachedAtUtc' is not null and (m ->> 'daysDone')::int = (m ->> 'daysRequired')::int)
                         from jsonb_array_elements(j #> '{chapters,0,milestones}') m), 'every Ark milestone reached and full');
  r := pg_temp.call('get_home_state', u1, '2026-11-15T13:00:00Z', null, 'u1.home.15');
  perform pg_temp.check(r -> 'journey' = '{"chapter":null,"milestone":null,"titleKey":null,"daysDone":0,"daysRequired":0,"allReached":true}', 'home: all reached');

  -- Days don't have to be in a row (a missed day never takes progress away), and a late offline day counts.
  perform pg_temp.check(pg_temp.day(u2, 1, 'u2.d1') = '[]', 'u2 day 1');
  perform pg_temp.check(pg_temp.day(u2, 10, 'u2.d10') = '[]', 'u2 day 10, after a gap');
  r := pg_temp.call('settle_lesson', u2, '2026-11-10T13:00:00Z', pg_temp.lesson(gen_random_uuid(), '2026-11-05', '2026-11-10T13:00:00Z'), 'u2.late');
  perform pg_temp.check((select jsonb_agg(m ->> 'value') from jsonb_array_elements(r -> 'milestones') m where m ->> 'kind' = 'journey_milestone')
    = '["signs_of_hope"]' and r ->> 'localDate' = '2026-11-05', 'a late offline day is the third day');

  -- Activity that doesn't count: a test ring and an unfinished lesson.
  r := pg_temp.call('settle_lesson', u3, '2026-11-01T12:00:01Z',
    jsonb_set(pg_temp.lesson(gen_random_uuid(), '2026-11-01'), '{completed}', 'false'), 'u3.unfinished');
  perform pg_temp.check(r ->> 'notRewardedReason' = 'not_completed', 'unfinished lesson recorded only');
  perform pg_temp.check((select count(*) from public.user_daily_activity where user_id = u3) = 0, 'no Scripture day for it');
  r := pg_temp.call('get_journey', u3, '2026-11-01T13:00:00Z', null, 'u3.journey');
  perform pg_temp.check((r ->> 'activeDaysTotal')::int = 0 and (r #>> '{chapters,0,milestones,0,daysDone}')::int = 0, 'nothing counted');

  -- Catch-up: a user already past two thresholds is awarded both on their next qualifying activity.
  for i in 1 .. 7 loop
    perform pg_temp.day(u3, i, 'u3.d' || i);
  end loop;
  delete from public.user_journey_milestones where user_id = u3;
  got := pg_temp.day(u3, 8, 'u3.d8');
  perform pg_temp.check(got = '["signs_of_hope","land_in_sight"]', 'catch-up awards both, in order: ' || got::text);

  -- No flight was ever needed.
  perform pg_temp.check(not exists (select 1 from public.adventure_runs where user_id in (u1, u2, u3)), 'no flights');
  perform pg_temp.check(not exists (select 1 from public.story_milestones where user_id in (u1, u2, u3)), 'no flight milestones');

  -- Each user reads only their own rows; signed-out callers are refused.
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.check((select count(*) from public.user_journey_milestones) = 1, 'u2 sees only its own milestone');
  perform pg_temp.check((select count(*) from public.journey_milestones) = 3, 'everyone reads the config');
  begin
    insert into public.user_journey_milestones (user_id, milestone, reached_at, local_date, active_days, settlement_session_id)
    values (u2, 'land_in_sight', now(), '2026-11-01', 1, gen_random_uuid());
    raise exception 'FAIL: a client wrote user_journey_milestones';
  exception when insufficient_privilege then null;
  end;
  reset role;
  r := pg_temp.call('get_journey', null, '2026-11-01T00:00:00Z', null, 'anon.journey');
  perform pg_temp.check((select err from _r where label = 'anon.journey') is not null, 'signed out: refused');
  perform pg_temp.check(not has_function_privilege('anon', 'public.get_journey()', 'execute'), 'anon has no execute');

  -- Balances still equal the ledger (journey milestones pay no XP).
  perform pg_temp.check(not exists (
    select 1 from public.user_balances b
    left join (select user_id, sum(xp) as xp, sum(energy) as energy from public.reward_events group by user_id) l using (user_id)
    where b.user_id in (u1, u2, u3) and (b.xp_total <> coalesce(l.xp, 0) or b.energy <> coalesce(l.energy, 0))), 'balances equal the ledger');
end $$;

select jsonb_build_object(
  'all_checks_passed', true,
  'calls_recorded', (select count(*) from _r),
  'journey_rows', (select count(*) from public.user_journey_milestones where user_id::text like 'dddddddd-%')) as result;

rollback;
