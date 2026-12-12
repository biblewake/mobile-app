-- SQL tests for migration 027 (the journey_milestone_reached event, events contract 1.4.0).
-- ONE transaction, BEGIN ... ROLLBACK: test data never commits. Send the file whole. The last
-- SELECT returns the event's property names for supabase/tests/outbox-keys.snapshot.json.

begin;

create temp table _r (label text primary key, res jsonb);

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

-- Settles a completed lesson for `uid` on `day` (UTC) as the `authenticated` role.
create function pg_temp.lesson(uid uuid, sid uuid, day text, sent text, label text)
returns jsonb
language plpgsql
as $$
declare
  r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('bible_wake.test_now', sent, true);
  execute 'set local role authenticated';
  execute 'select public.settle_lesson($1)' into r using jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', 'lesson', 'activitySessionId', sid,
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000027',
    'startedAtUtc', day || 'T12:00:00Z', 'completedAtUtc', day || 'T12:00:00Z', 'deviceTimeZone', 'UTC',
    'clientCreatedAtUtc', day || 'T12:00:00Z', 'clientSentAtUtc', sent, 'appVersion', '2.0.0',
    'passagePath', 'rooted-in-the-word/unit-01/1jn-4-19', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 6, 'exercisesTotal', 6,
    'hintsUsed', 0, 'unaidedRecallScore', 0.88);
  execute 'reset role';
  insert into _r values (label, r);
  return r;
end;
$$;

insert into auth.users (id, aud, role, email)
values ('eeeeeeee-0027-4000-8000-000000000001', 'authenticated', 'authenticated', 'journey-event-1@example.invalid');

do $$
declare
  u uuid := 'eeeeeeee-0027-4000-8000-000000000001';
  third uuid := 'eeeeeeee-0027-4000-8000-0000000000d3';
  e jsonb;
begin
  perform pg_temp.lesson(u, gen_random_uuid(), '2026-11-01', '2026-11-01T12:00:01Z', 'd1');
  perform pg_temp.lesson(u, gen_random_uuid(), '2026-11-02', '2026-11-02T12:00:01Z', 'd2');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u and name = 'journey_milestone_reached') = 0,
    'no event before the third day');
  perform pg_temp.lesson(u, third, '2026-11-03', '2026-11-03T12:00:01Z', 'd3');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u and name = 'journey_milestone_reached') = 1,
    'one event on the third day');
  e := (select properties from public.analytics_outbox where user_id = u and name = 'journey_milestone_reached');
  perform pg_temp.check(e ->> 'milestone' = 'signs_of_hope' and e ->> 'region' = 'ark' and (e ->> 'active_days')::int = 3,
    'milestone, region and active days');
  perform pg_temp.check(e ->> 'event_id' = private.event_id(third::text || '|journey_milestone_reached|signs_of_hope')::text,
    'the event id is the session and the milestone');
  -- A replay writes nothing.
  perform pg_temp.lesson(u, third, '2026-11-03', '2026-11-04T09:00:00Z', 'd3.replay');
  perform pg_temp.check((select res ->> 'replayed' from _r where label = 'd3.replay') = 'true', 'replayed');
  perform pg_temp.check((select count(*) from public.analytics_outbox where user_id = u and name = 'journey_milestone_reached') = 1,
    'still one event after the replay');
end $$;

select jsonb_build_object(
  'all_checks_passed', true,
  'keys', (select jsonb_object_agg(name, keys) from (
             select name, (select jsonb_agg(k order by k) from jsonb_object_keys(properties) as k) as keys
             from public.analytics_outbox
             where user_id = 'eeeeeeee-0027-4000-8000-000000000001' and name = 'journey_milestone_reached') as s)) as result;

rollback;
