-- SQL tests for migration 021 (mastery and retention bonuses, settlement 1.5.0).
--
-- Runs the shared cases in lib/learn/mastery-cases.json (embedded below verbatim; a node test
-- checks that) through the public settle_* RPCs as the `authenticated` role, one throwaway user
-- per case, then replays every request. ONE transaction, BEGIN ... ROLLBACK: test data never
-- commits, even on the NEW project. Send the file whole. Any failure raises "FAIL: ...". The
-- last SELECT reports the counts and the outbox keys of the two mastery events (for
-- supabase/tests/outbox-keys.snapshot.json).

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

-- The request a case step stands for (defaults as the cases file describes).
create function pg_temp.step_request(step jsonb, sid uuid, completed text, sent text)
returns jsonb
language plpgsql
as $$
declare
  passage text := 'rooted-in-the-word/unit-01/' || coalesce(step ->> 'passage', 'jhn-3-16');
  edition text := coalesce(step ->> 'edition', 'engwebp');
  done jsonb := coalesce(step -> 'completed', 'true'::jsonb);
  kind text := step ->> 'kind';
  ring text := coalesce(step ->> 'ring', 'scheduled');
  alarm uuid := gen_random_uuid();
  scheduled text := left(completed, 11) || '11:58:00Z';
  base jsonb;
begin
  base := jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', case kind when 'alarm' then 'alarm_recital' else kind end,
    'activitySessionId', sid, 'installationId', 'c41e0000-2222-4a5b-8c6d-000000000021',
    'startedAtUtc', completed, 'completedAtUtc', completed, 'deviceTimeZone', 'UTC',
    'clientCreatedAtUtc', completed, 'clientSentAtUtc', sent, 'appVersion', '2.0.0');
  if kind = 'lesson' then
    return base || jsonb_build_object('passagePath', passage, 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
      'edition', edition, 'completed', done, 'exercisesCompleted', 8, 'exercisesTotal', 8, 'hintsUsed', 2,
      'unaidedRecallScore', step -> 'score');
  elsif kind = 'review' then
    return base || jsonb_build_object('passagePath', passage, 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
      'edition', edition, 'wasScheduled', true, 'completed', done, 'recallScore', step -> 'score',
      'passed', coalesce(step -> 'passed', 'true'::jsonb), 'hintsUsed', 1);
  end if;
  return base || jsonb_build_object(
    'occurrence', jsonb_build_object(
      'occurrenceId', case when ring = 'scheduled' then private.alarm_occurrence_id(alarm, scheduled::timestamptz) else gen_random_uuid() end,
      'alarmId', alarm,
      'scheduledForUtc', case when ring = 'scheduled' then scheduled end,
      'kind', ring, 'snoozeCount', 0),
    'mode', coalesce(step ->> 'mode', 'memory'),
    'outcome', step ->> 'outcome',
    'scripture', jsonb_build_object('passagePath', passage, 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
      'ref', jsonb_build_object('book', 'JHN', 'chapter', 3, 'verse', 16), 'edition', edition),
    'evidence', jsonb_build_object('method', coalesce(step ->> 'method', 'speech'), 'score', step -> 'score',
      'passMark', 0.85, 'scoredOffline', false, 'attempts', 1, 'hintsUsed', coalesce(step -> 'hints', '0'::jsonb),
      'scoringVersion', '1.0.0'));
end;
$$;

create temp table _cases as select $cases$
{
  "_about": "Shared cases for the mastery and retention bonuses (BW-G2-05, settlement 1.5.0). lib/learn/mastery.test.mjs runs them through recallAttemptFromRequest + applyAttempt; supabase/tests/sql/021_mastery_bonuses.test.sql embeds this file verbatim and runs them through the settle_* RPCs. Steps settle in the order listed. Each step defaults to: passage jhn-3-16, edition engwebp, completed true, hints 0, passed true, alarm in memory mode at a scheduled occurrence with method speech. `expect` lists the bonuses that step's settlement pays, once per user, kind and passage.",
  "cases": [
    {
      "name": "a lesson, then a review the next day: mastered",
      "steps": [
        { "kind": "lesson", "date": "2026-11-01", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-02", "score": 0.92, "expect": ["verse_mastered"] }
      ]
    },
    {
      "name": "several successes on one day are one success day",
      "steps": [
        { "kind": "lesson", "date": "2026-11-01", "score": 1, "expect": [] },
        { "kind": "review", "date": "2026-11-01", "score": 1, "expect": [] },
        { "kind": "alarm", "date": "2026-11-01", "score": 1, "outcome": "recited_passed", "expect": [] },
        { "kind": "review", "date": "2026-11-02", "score": 0.9, "expect": ["verse_mastered"] }
      ]
    },
    {
      "name": "retention needs a 14-day gap after mastery",
      "steps": [
        { "kind": "lesson", "date": "2026-11-01", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-02", "score": 0.95, "expect": ["verse_mastered"] },
        { "kind": "review", "date": "2026-11-05", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-12", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-26", "score": 0.95, "expect": ["retention_confirmed"] },
        { "kind": "review", "date": "2026-12-26", "score": 1, "expect": [] }
      ]
    },
    {
      "name": "a gap before mastery is not retention",
      "steps": [
        { "kind": "review", "date": "2026-11-01", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-20", "score": 0.95, "expect": ["verse_mastered"] },
        { "kind": "review", "date": "2026-11-21", "score": 0.95, "expect": [] },
        { "kind": "alarm", "date": "2026-12-05", "score": 0.95, "outcome": "recited_passed", "expect": ["retention_confirmed"] }
      ]
    },
    {
      "name": "only unaided successes of 0.9 or more count",
      "steps": [
        { "kind": "lesson", "date": "2026-11-01", "score": 0.89, "expect": [] },
        { "kind": "review", "date": "2026-11-02", "score": 0.95, "passed": false, "expect": [] },
        { "kind": "alarm", "date": "2026-11-03", "score": 0.95, "outcome": "recited_passed", "hints": 1, "expect": [] },
        { "kind": "alarm", "date": "2026-11-04", "score": 1, "outcome": "declared", "mode": "declare", "expect": [] },
        { "kind": "alarm", "date": "2026-11-05", "score": 0.95, "outcome": "recited_passed", "ring": "test", "expect": [] },
        { "kind": "alarm", "date": "2026-11-06", "score": null, "outcome": "recited_passed", "method": "none", "expect": [] },
        { "kind": "alarm", "date": "2026-11-07", "score": 0.95, "outcome": "recited_failed", "expect": [] },
        { "kind": "lesson", "date": "2026-11-08", "score": 0.95, "completed": false, "expect": [] },
        { "kind": "review", "date": "2026-11-09", "score": 0.95, "completed": false, "passed": true, "expect": [] },
        { "kind": "review", "date": "2026-11-10", "score": 0.95, "expect": [] },
        { "kind": "alarm", "date": "2026-11-11", "score": 0.9, "outcome": "recited_passed", "method": "typed", "expect": ["verse_mastered"] }
      ]
    },
    {
      "name": "a late offline sync counts by its own date",
      "steps": [
        { "kind": "review", "date": "2026-11-10", "score": 0.95, "expect": [] },
        { "kind": "alarm", "date": "2026-11-03", "score": 0.95, "outcome": "recited_passed", "expect": ["verse_mastered"] },
        { "kind": "review", "date": "2026-11-24", "score": 0.95, "expect": ["retention_confirmed"] }
      ]
    },
    {
      "name": "a late sync that fills a gap removes nothing already paid and adds no retention",
      "steps": [
        { "kind": "review", "date": "2026-11-20", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-21", "score": 0.95, "expect": ["verse_mastered"] },
        { "kind": "review", "date": "2026-11-03", "score": 0.95, "expect": [] }
      ]
    },
    {
      "name": "editions keep separate success days; the bonus is once per passage",
      "steps": [
        { "kind": "review", "date": "2026-11-01", "score": 0.95, "edition": "engkjv", "expect": [] },
        { "kind": "review", "date": "2026-11-02", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-03", "score": 0.95, "expect": ["verse_mastered"] },
        { "kind": "review", "date": "2026-11-04", "score": 0.95, "edition": "engkjv", "expect": [] }
      ]
    },
    {
      "name": "passages are separate",
      "steps": [
        { "kind": "review", "date": "2026-11-01", "score": 0.95, "expect": [] },
        { "kind": "review", "date": "2026-11-02", "score": 0.95, "passage": "rom-5-8", "expect": [] },
        { "kind": "lesson", "date": "2026-11-02", "score": 0.95, "expect": ["verse_mastered"] },
        { "kind": "alarm", "date": "2026-11-03", "score": 0.95, "outcome": "recited_passed", "passage": "rom-5-8", "expect": ["verse_mastered"] }
      ]
    }
  ]
}
$cases$::jsonb as doc;

create temp table _sent (uid uuid, label text, fn text, request jsonb, step_no integer);

do $$
declare
  c jsonb;
  step jsonb;
  ci integer := 0;
  si integer;
  uid uuid;
  sid uuid;
  completed timestamptz;
  arrival timestamptz;
  req jsonb;
  res jsonb;
  fn text;
  got jsonb;
  want jsonb;
begin
  for c in select jsonb_array_elements(doc -> 'cases') from _cases loop
    ci := ci + 1;
    uid := ('bbbbbbbb-0000-4000-8000-' || lpad(ci::text, 12, '0'))::uuid;
    insert into auth.users (id, aud, role, email)
      values (uid, 'authenticated', 'authenticated', 'mastery-test-' || ci || '@example.invalid');
    arrival := null;
    si := 0;
    for step in select jsonb_array_elements(c -> 'steps') loop
      si := si + 1;
      completed := ((step ->> 'date') || 'T12:00:00Z')::timestamptz;
      arrival := greatest(completed, coalesce(arrival, completed)) + interval '1 minute';
      sid := gen_random_uuid();
      req := pg_temp.step_request(step, sid, private.utc_instant_text(completed), private.utc_instant_text(arrival));
      fn := case step ->> 'kind' when 'alarm' then 'settle_alarm_recital' when 'lesson' then 'settle_lesson' else 'settle_review' end;
      res := pg_temp.call(fn, uid, private.utc_instant_text(arrival), req, ci || '.' || si);
      insert into _sent values (uid, ci || '.' || si, fn, req, si);
      perform pg_temp.check(res ->> 'status' = 'settled', format('case %s step %s settled: %s', ci, si, res));
      perform pg_temp.check(res ->> 'localDate' = step ->> 'date', format('case %s step %s local date', ci, si));
      got := coalesce((select jsonb_agg(m ->> 'kind') from jsonb_array_elements(res -> 'milestones') m
                       where m ->> 'kind' in ('verse_mastered', 'retention_confirmed')), '[]'::jsonb);
      want := step -> 'expect';
      perform pg_temp.check(got = want, format('case "%s" step %s: milestones %s, expected %s', c ->> 'name', si, got, want));
      got := coalesce((select jsonb_agg(a ->> 'source') from jsonb_array_elements(res -> 'award') a
                       where a ->> 'source' in ('verse_mastered', 'retention_confirmed')), '[]'::jsonb);
      perform pg_temp.check(got = want, format('case "%s" step %s: award lines %s', c ->> 'name', si, got));
      perform pg_temp.check(not exists (select 1 from jsonb_array_elements(res -> 'milestones') m
          where m ->> 'kind' in ('verse_mastered', 'retention_confirmed')
            and m ->> 'value' <> 'rooted-in-the-word/unit-01/' || coalesce(step ->> 'passage', 'jhn-3-16')),
        'milestone value is the passage path');
      perform pg_temp.check((res #>> '{balances,xpTotal}')::integer
          = (select coalesce(sum(e.xp), 0) from public.reward_events e where e.user_id = uid),
        format('case %s step %s: balance equals the ledger', ci, si));
    end loop;
  end loop;
end $$;

-- Replays: the same body (a later clientSentAtUtc) returns the stored award, no milestones, and
-- pays nothing again.
do $$
declare
  s record;
  before_events integer := (select count(*) from public.reward_events);
  before_xp bigint := (select sum(xp_total) from public.user_balances);
  res jsonb;
  original jsonb;
begin
  for s in select * from _sent order by label loop
    original := (select r.res from _r r where r.label = s.label);
    res := pg_temp.call(s.fn, s.uid, '2027-03-01T00:00:00Z',
      jsonb_set(s.request, '{clientSentAtUtc}', '"2027-03-01T00:00:00Z"'), 'replay.' || s.label);
    perform pg_temp.check(res ->> 'status' = 'settled' and (res ->> 'replayed')::boolean, 'replay settled: ' || s.label);
    perform pg_temp.check(res -> 'milestones' = '[]'::jsonb, 'replay has no milestones: ' || s.label);
    perform pg_temp.check(res -> 'award' = original -> 'award', 'replay returns the stored award: ' || s.label);
  end loop;
  perform pg_temp.check((select count(*) from public.reward_events) = before_events, 'replays wrote no reward events');
  perform pg_temp.check((select sum(xp_total) from public.user_balances) = before_xp, 'replays added no XP');
end $$;

-- Bonuses: unique per user, kind and passage; the 40 / 25 XP from reward_rules; outbox events.
do $$
begin
  perform pg_temp.check(not exists (
    select 1 from public.reward_events e
    where e.source in ('verse_mastered', 'retention_confirmed')
    group by e.user_id, e.source, e.subject having count(*) > 1), 'one bonus per user, kind and passage');
  perform pg_temp.check(not exists (
    select 1 from public.reward_events e join public.reward_rules r on r.source = e.source
    where e.source in ('verse_mastered', 'retention_confirmed') and (e.xp <> r.xp or e.energy <> 0)), 'bonus XP from the rules');
  perform pg_temp.check(
    (select count(*) from public.analytics_outbox o
      where o.user_id::text like 'bbbbbbbb-%' and o.name = 'verse_mastered')
    = (select count(*) from public.reward_events e where e.user_id::text like 'bbbbbbbb-%' and e.source = 'verse_mastered'),
    'one verse_mastered event per bonus');
  perform pg_temp.check(
    (select count(*) from public.analytics_outbox o
      where o.user_id::text like 'bbbbbbbb-%' and o.name = 'verse_retention_confirmed')
    = (select count(*) from public.reward_events e where e.user_id::text like 'bbbbbbbb-%' and e.source = 'retention_confirmed'),
    'one verse_retention_confirmed event per bonus');
  -- Each settled event's xp_awarded includes the bonus lines of its settlement.
  perform pg_temp.check((
    select count(*) filter (where (o.properties ->> 'xp_awarded')::integer
                                  = (select coalesce(sum((a ->> 'xp')::integer), 0) from jsonb_array_elements(s.response -> 'award') a))
         = count(*) and count(*) filter (where s.response -> 'award' @> '[{"source": "verse_mastered"}]') > 0
    from public.activity_settlements s
    join public.analytics_outbox o on o.event_id = private.event_id(s.activity_session_id::text || '|' ||
      case s.activity_type when 'alarm_recital' then 'alarm_recital_settled' when 'lesson' then 'lesson_settled' else 'review_settled' end)
    where s.user_id::text like 'bbbbbbbb-%'), 'settled events count the bonus XP');
end $$;

-- Reaching this statement means every check above passed.
select jsonb_build_object(
  'all_checks_passed', true,
  'calls_recorded', (select count(*) from _r),
  'bonuses', (select jsonb_object_agg(source, n) from (
      select source, count(*) as n from public.reward_events
      where user_id::text like 'bbbbbbbb-%' and source in ('verse_mastered', 'retention_confirmed') group by source) b),
  'keys', (select jsonb_object_agg(name, keys) from (
      select distinct on (name) name,
             (select jsonb_agg(k order by k) from jsonb_object_keys(properties) as k) as keys
      from public.analytics_outbox
      where user_id::text like 'bbbbbbbb-%' and name in ('verse_mastered', 'verse_retention_confirmed')
      order by name) as s)) as result;

rollback;
