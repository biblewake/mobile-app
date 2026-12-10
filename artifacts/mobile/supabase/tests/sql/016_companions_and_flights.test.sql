-- SQL tests for migration 016 (companions and flights), through the public RPCs as the
-- `authenticated` role, at pinned server times (bible_wake.test_now).
--
-- It runs as ONE transaction that opens with BEGIN and ends with ROLLBACK, because it creates
-- throwaway auth users: test data never commits, even on the NEW project. Send the file whole;
-- the last SELECT before the ROLLBACK returns {"all_checks_passed": true, ...}, and any
-- failure raises "FAIL: …".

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
  insert into _r values (label, coalesce(r, 'null'::jsonb));
  return r;
end;
$$;

create function pg_temp.base(kind text, completed text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', '1.1.0', 'activityType', kind, 'activitySessionId', gen_random_uuid(),
    'installationId', 'c41e0000-2222-4a5b-8c6d-000000000002',
    'startedAtUtc', completed, 'completedAtUtc', completed, 'deviceTimeZone', 'America/Chicago',
    'clientCreatedAtUtc', completed, 'clientSentAtUtc', completed, 'appVersion', '2.0.0');
$$;

create function pg_temp.step(step text, kind text, run uuid, at_utc text, extra jsonb default '{}')
returns jsonb
language sql
as $$
  select pg_temp.base('adventure_step', at_utc)
    || jsonb_build_object('adventureRunId', run, 'step', step, 'adventureKind', kind) || extra;
$$;

create function pg_temp.lesson(at_utc text, kind text default 'lesson')
returns jsonb
language sql
as $$
  select pg_temp.base(kind, at_utc) || jsonb_build_object(
    'passagePath', 'rooted-in-the-word/unit-01/1jn-4-19', 'contentVersionRef', 'rooted-in-the-word/unit-01@1',
    'edition', 'engwebp', 'completed', true, 'exercisesCompleted', 6, 'exercisesTotal', 6, 'hintsUsed', 0,
    'unaidedRecallScore', 0.88, 'locale', 'en', 'mode', 'read');
$$;

-- Earns a full readiness bar on one local day: a lesson (+20), a confession (+20) and a
-- scheduled alarm recital (+20).
create function pg_temp.earn(uid uuid, day date, label text)
returns void
language plpgsql
as $$
declare
  at_utc text := to_char(day + time '15:00', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  alarm uuid := '3f2b6c1e-8d4a-4f7b-9c2e-0000000000f1';
  slot timestamptz := day + time '12:30';
begin
  perform pg_temp.call('settle_lesson', uid, at_utc, pg_temp.lesson(at_utc), label || '.lesson');
  perform pg_temp.call('settle_confession', uid, at_utc, pg_temp.lesson(at_utc, 'confession'), label || '.confession');
  perform pg_temp.call('settle_alarm_recital', uid, at_utc, pg_temp.base('alarm_recital', at_utc) || jsonb_build_object(
    'occurrence', jsonb_build_object('occurrenceId', private.alarm_occurrence_id(alarm, slot), 'alarmId', alarm,
      'scheduledForUtc', to_char(slot at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:"00Z"'), 'kind', 'scheduled', 'snoozeCount', 0),
    'mode', 'declare', 'outcome', 'declared', 'scripture', null,
    'evidence', jsonb_build_object('method', 'none', 'score', null, 'passMark', null, 'scoredOffline', false,
      'attempts', 1, 'hintsUsed', 0)), label || '.recital');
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

insert into auth.users (id, aud, role, email)
select ('bbbbbbbb-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'authenticated', 'authenticated',
       'flight-test-' || n || '@example.invalid'
from generate_series(1, 5) as n;

-- ── Companion ────────────────────────────────────────────
select pg_temp.call('set_companion_name', 'bbbbbbbb-0000-4000-8000-000000000001', '2026-12-01T15:00:00Z',
  '{"name": "  Pip \t the  Dove ", "chosenAtUtc": "2026-12-01T15:00:00Z"}', 'c.adopt');
select pg_temp.call('set_companion_name', 'bbbbbbbb-0000-4000-8000-000000000001', '2026-12-01T15:01:00Z',
  '{"name": "Pip the Dove", "chosenAtUtc": "2026-12-01T15:01:00Z"}', 'c.same_name');
select pg_temp.call('set_companion_name', 'bbbbbbbb-0000-4000-8000-000000000001', '2026-12-01T15:02:00Z',
  '{"name": "<b>Pip</b>", "chosenAtUtc": "2026-12-01T15:02:00Z"}', 'c.markup');
select pg_temp.call('set_companion_name', 'bbbbbbbb-0000-4000-8000-000000000001', '2026-12-01T15:02:00Z',
  '{"name": "   ", "chosenAtUtc": "2026-12-01T15:02:00Z"}', 'c.empty');
select pg_temp.call('set_companion_name', null, '2026-12-01T15:02:00Z',
  '{"name": "Pip", "chosenAtUtc": "2026-12-01T15:02:00Z"}', 'c.signed_out');
select pg_temp.call('get_companion', 'bbbbbbbb-0000-4000-8000-000000000001', '2026-12-01T15:03:00Z', null, 'c.get');
select pg_temp.call('get_companion', 'bbbbbbbb-0000-4000-8000-000000000002', '2026-12-01T15:03:00Z', null, 'c.get_other');

-- Growth comes only from settlement: adopt, then 7 Scripture-active days.
select pg_temp.call('set_companion_name', 'bbbbbbbb-0000-4000-8000-000000000002', '2026-12-01T14:00:00Z',
  '{"name": "Olive", "chosenAtUtc": "2026-12-01T14:00:00Z"}', 'g.adopt');
do $$
begin
  for n in 0 .. 6 loop
    perform pg_temp.call('settle_lesson', 'bbbbbbbb-0000-4000-8000-000000000002',
      to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.lesson(to_char(timestamptz '2026-12-01T15:00:00Z' + make_interval(days => n), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'g.day' || (n + 1));
  end loop;
end $$;
select pg_temp.call('set_companion_name', 'bbbbbbbb-0000-4000-8000-000000000002', '2026-12-08T15:00:00Z',
  '{"name": "Olive Branch", "chosenAtUtc": "2026-12-08T15:00:00Z"}', 'g.rename');

-- ── Flights: the intro ───────────────────────────────────
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:00Z',
  pg_temp.step('start', 'standard', 'cccccccc-0000-4000-8000-000000000000', '2026-12-01T14:00:00Z'), 'f.standard_before_intro');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:00Z',
  pg_temp.step('start', 'intro', 'cccccccc-0000-4000-8000-000000000001', '2026-12-01T14:00:00Z'), 'f.intro_start');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:01Z',
  pg_temp.step('start', 'intro', 'cccccccc-0000-4000-8000-000000000002', '2026-12-01T14:00:01Z'), 'f.second_start_while_active');
create temp table _claim as select pg_temp.step('claim', 'intro', 'cccccccc-0000-4000-8000-000000000001', '2026-12-01T14:00:02Z') as req;
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:02Z',
  (select req from _claim), 'f.intro_claim');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:30Z',
  (select jsonb_set(req, '{clientSentAtUtc}', '"2026-12-01T14:00:30Z"') from _claim), 'f.intro_claim_replay');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:31Z',
  (select req || '{"choiceId": "x"}' from _claim), 'f.intro_claim_changed_body');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:00:32Z',
  pg_temp.step('claim', 'intro', 'cccccccc-0000-4000-8000-000000000001', '2026-12-01T14:00:32Z'), 'f.intro_claim_other_device');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:01:00Z',
  pg_temp.step('start', 'intro', 'cccccccc-0000-4000-8000-000000000003', '2026-12-01T14:01:00Z'), 'f.intro_again');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-01T14:02:00Z',
  pg_temp.step('start', 'standard', 'cccccccc-0000-4000-8000-000000000004', '2026-12-01T14:02:00Z'), 'f.energy_low');

-- ── Standard flights: four days, one a day ───────────────
do $$
declare
  day date;
  n integer := 0;
  run uuid;
  start_at timestamptz;
  minutes integer;
begin
  foreach day in array array['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']::date[] loop
    n := n + 1;
    perform pg_temp.earn('bbbbbbbb-0000-4000-8000-000000000003', day, 'f.std' || n || '.earn');
    run := ('dddddddd-0000-4000-8000-00000000000' || n)::uuid;
    start_at := day + time '16:00';
    perform pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003',
      to_char(start_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.step('start', 'standard', run, to_char(start_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), 'f.std' || n || '.start');
    -- Too early by the server clock (the device clock can't bring the dove home early).
    perform pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003',
      to_char(start_at + interval '10 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.step('claim', 'standard', run, to_char(start_at + interval '10 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'f.std' || n || '.claim_early');
    minutes := case when n <= 3 then 45 else 180 end;
    perform pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003',
      to_char(start_at + make_interval(mins => minutes), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      pg_temp.step('claim', 'standard', run, to_char(start_at + make_interval(mins => minutes), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'f.std' || n || '.claim');
  end loop;
end $$;
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-05T22:00:00Z',
  pg_temp.step('start', 'standard', 'dddddddd-0000-4000-8000-000000000009', '2026-12-05T22:00:00Z'), 'f.flown_today');

-- A locked region, then a template retired mid-flight.
select pg_temp.earn('bbbbbbbb-0000-4000-8000-000000000003', '2026-12-06', 'f.day6');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-06T16:00:00Z',
  pg_temp.step('start', 'standard', 'dddddddd-0000-4000-8000-00000000000a', '2026-12-06T16:00:00Z', '{"regionKey": "first_shore"}'),
  'f.region_locked');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-06T16:01:00Z',
  pg_temp.step('start', 'standard', 'dddddddd-0000-4000-8000-00000000000b', '2026-12-06T16:01:00Z'), 'f.retire.start');
update public.story_templates set editorial_status = 'retired', enabled = false
  where (template_id, version) = (select template_id, template_version from public.adventure_runs
                                  where adventure_run_id = 'dddddddd-0000-4000-8000-00000000000b');
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000003', '2026-12-09T09:00:00Z',
  pg_temp.step('claim', 'standard', 'dddddddd-0000-4000-8000-00000000000b', '2026-12-09T09:00:00Z'), 'f.retire.late_claim');

-- With story preview off, draft stories never fly, and nothing is spent or written.
update public.feature_flags set value = false where key = 'story_preview';
select pg_temp.call('settle_adventure_step', 'bbbbbbbb-0000-4000-8000-000000000004', '2026-12-01T14:00:00Z',
  pg_temp.step('start', 'intro', 'cccccccc-0000-4000-8000-000000000041', '2026-12-01T14:00:00Z'), 'p.intro_no_published');
update public.feature_flags set value = true where key = 'story_preview';

-- ── Assertions ───────────────────────────────────────────
do $$
declare
  r jsonb;
  run jsonb;
begin
  -- Companion
  r := (select res from _r where label = 'c.adopt');
  perform pg_temp.check(r ->> 'status' = 'saved' and r #>> '{companion,name}' = 'Pip the Dove'
    and (r #>> '{companion,growthStage}')::int = 0, 'companion adopted with the normalized name');
  r := (select res from _r where label = 'c.same_name');
  perform pg_temp.check(r #>> '{companion,nameUpdatedAt}' = (select res #>> '{companion,nameUpdatedAt}' from _r where label = 'c.adopt'),
    'saving the same name keeps name_updated_at');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'c.markup') = 'invalid_character', 'markup refused');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'c.empty') = 'empty', 'empty refused');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'c.signed_out') = 'not_authenticated', 'signed out');
  perform pg_temp.check((select res #>> '{name}' from _r where label = 'c.get') = 'Pip the Dove', 'get_companion');
  perform pg_temp.check((select res from _r where label = 'c.get_other') = 'null', 'no companion yet: null');
  perform pg_temp.check((select (res #>> '{companion,growthStage}')::int from _r where label = 'g.rename') = 1
    and (select res #>> '{companion,adoptedAt}' from _r where label = 'g.rename')
        = (select res #>> '{companion,adoptedAt}' from _r where label = 'g.adopt')
    and (select res #>> '{companion,nameUpdatedAt}' from _r where label = 'g.rename')
        <> (select res #>> '{companion,nameUpdatedAt}' from _r where label = 'g.adopt'),
    'growth stage 1 after 7 active days; rename keeps adopted_at');
  perform pg_temp.check((select res -> 'milestones' from _r where label = 'g.day7') @> '[{"kind": "growth_stage_up", "value": 1}]',
    'growth_stage_up reported on day 7');

  -- The intro
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'f.standard_before_intro') = 'intro_not_claimed',
    'standard flight needs the intro first');
  r := (select res from _r where label = 'f.intro_start');
  run := r #> '{adventure,run}';
  perform pg_temp.check(r ->> 'status' = 'settled' and run ->> 'templateId' = 'ark.intro' and run ->> 'flightClass' = 'intro'
    and run ->> 'startedAtUtc' = run ->> 'returnsAtUtc' and r -> 'award' = '[{"source": "adventure_step", "xp": 0, "energy": 0}]'
    and not (r ->> 'rewarded')::boolean, 'intro: free, no wait, ark.intro');
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'f.second_start_while_active') = 'active_flight',
    'one active flight');
  r := (select res from _r where label = 'f.intro_claim');
  perform pg_temp.check(r #> '{adventure,storyMilestones}' = '["intro_claimed"]'
    and r -> 'milestones' = '[{"kind": "story_milestone", "value": "intro_claimed"}]'
    and r #>> '{adventure,run,rewardItemId}' = 'keepsake.feather' and r -> 'award' = '[]', 'intro claim: milestone and keepsake');
  r := (select res from _r where label = 'f.intro_claim_replay');
  perform pg_temp.check((r ->> 'replayed')::boolean and r -> 'milestones' = '[]' and r #> '{adventure,storyMilestones}' = '[]'
    and r #>> '{adventure,run,claimedAtUtc}' is not null, 'claim replay repeats no milestone');
  perform pg_temp.check((select res ->> 'error' from _r where label = 'f.intro_claim_changed_body') = 'session_conflict',
    'same session, different body');
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'f.intro_claim_other_device') = 'already_claimed',
    'second claim from another device');
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'f.intro_again') = 'intro_already_claimed',
    'intro once per user');
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'f.energy_low') = 'energy_low', 'energy low');

  -- Standard flights: rotation (never seen first, then least recent), classes, the server timer
  perform pg_temp.check((select array_agg(res #>> '{adventure,run,templateId}' order by label) from _r
                         where label in ('f.std1.start', 'f.std2.start', 'f.std3.start', 'f.std4.start'))
    = array['ark.cloud-shapes', 'ark.gentle-wind', 'ark.sunlight-on-water', 'ark.cloud-shapes'], 'repeatable rotation');
  perform pg_temp.check((select array_agg(res #>> '{adventure,run,flightClass}' order by label) from _r
                         where label in ('f.std1.start', 'f.std2.start', 'f.std3.start', 'f.std4.start'))
    = array['early', 'early', 'early', 'standard'], 'early for the first 3, then standard');
  perform pg_temp.check((select bool_and(res -> 'award' = '[{"source": "adventure_step", "xp": 0, "energy": -60}]'
                                         and (res #>> '{balances,energy}')::int = 0)
                         from _r where label like 'f.std_.start'), 'a standard flight spends a full bar');
  perform pg_temp.check((select bool_and(res ->> 'notEligibleReason' = 'not_returned_yet') from _r where label like 'f.std_.claim_early'),
    'no claim before the server-clock return');
  perform pg_temp.check((select bool_and(res ->> 'status' = 'settled' and res -> 'milestones' = '[]' and res -> 'award' = '[]')
                         from _r where label like 'f.std_.claim'), 'standard claims: no XP, no P1 milestone in Release 1');
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'f.flown_today') = 'flown_today', 'one standard flight a day');
  r := (select res from _r where label = 'f.region_locked');
  perform pg_temp.check(r ->> 'notEligibleReason' = 'region_locked', 'P1 region locked in Release 1');
  perform pg_temp.check((select res ->> 'status' from _r where label = 'f.retire.start') = 'settled', 'start after a refusal: nothing was spent');
  r := (select res from _r where label = 'f.retire.late_claim');
  perform pg_temp.check(r ->> 'status' = 'settled' and r #>> '{adventure,run,rewardItemId}' is not null,
    'a template retired mid-flight still claims, days later');
  perform pg_temp.check((select res ->> 'notEligibleReason' from _r where label = 'p.intro_no_published') = 'no_eligible_template'
    and not exists (select 1 from public.adventure_runs where user_id = 'bbbbbbbb-0000-4000-8000-000000000004')
    and not exists (select 1 from public.activity_settlements where user_id = 'bbbbbbbb-0000-4000-8000-000000000004'),
    'preview off: no draft flies, nothing written');

  -- Invariants
  perform pg_temp.check((select count(*) from public.story_milestones where user_id = 'bbbbbbbb-0000-4000-8000-000000000003') = 1,
    'intro_claimed stored once');
  perform pg_temp.check(not exists (
    select 1 from public.user_balances b
    left join (select user_id, sum(xp) as xp, sum(energy) as energy from public.reward_events group by user_id) l using (user_id)
    where b.xp_total <> coalesce(l.xp, 0) or b.energy <> coalesce(l.energy, 0)), 'balances equal the ledger (spends included)');
  perform pg_temp.check((select bool_and((res #>> '{streak,activeDaysTotal}')::int
                                         = (select count(*) from public.user_daily_activity
                                            where user_id = 'bbbbbbbb-0000-4000-8000-000000000003'
                                              and local_date <= (res ->> 'localDate')::date))
                         from _r where label in ('f.intro_claim', 'f.std4.claim')),
    'flights never make a day Scripture-active');
end $$;

-- ── RLS ──────────────────────────────────────────────────
do $$
declare
  n integer;
begin
  perform set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000003", "role": "authenticated"}', true);
  set local role authenticated;
  select count(*) into n from public.adventure_runs;
  perform pg_temp.check(n = 6, 'user 3 sees their own 6 runs');
  select count(*) into n from public.companions;
  perform pg_temp.check(n = 0, 'user 3 sees no one else''s companion');
  select count(*) into n from public.story_templates;
  perform pg_temp.check(n = 3, 'catalogue readable: the 3 enabled drafts with preview on (one retired)');
  begin
    insert into public.story_milestones (user_id, milestone, adventure_run_id, claim_session_id, narrative_version, claimed_at)
    values ('bbbbbbbb-0000-4000-8000-000000000003', 'olive_leaf_found', 'cccccccc-0000-4000-8000-000000000001',
            gen_random_uuid(), 1, now());
    raise exception 'FAIL: client wrote story_milestones';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.companions set growth_stage = 3;
    raise exception 'FAIL: client wrote companions';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

select jsonb_build_object('all_checks_passed', true, 'calls_recorded', (select count(*) from _r)) as result;

rollback;
