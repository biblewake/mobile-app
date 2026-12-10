-- ──────────────────────────────────────────────────────────
-- 021 Mastery and retention bonuses (BW-G2-05, settlement contract 1.5.0)
--
-- Settlement now pays the verse_mastered (+40 XP) and retention_confirmed (+25 XP) bonuses by
-- A2's rules (MASTERY_RULES / recallAttemptFromRequest in lib/learn/scheduler.ts). Both sides run
-- lib/learn/mastery-cases.json (supabase/tests/sql/021_mastery_bonuses.test.sql embeds it).
--
--   * a success: unaided recall of a passage scoring 0.9 or more (private.is_recall_success)
--   * success days: distinct local dates of successes per user, passage and edition
--   * verse_mastered: 2 or more success days
--   * retention_confirmed: after the second success day, a success day 14 or more days after the
--     one before it
--   * paid once per user, kind and passage (reward_events_unique_bonus), to the first settlement
--     that meets the rule, inside the same transaction; replays return the stored award
--
-- settle_core (015) is replaced unchanged except for step 6b, so the bonus XP is in the response,
-- the level-up check and the stored response the outbox trigger reads. The outbox trigger (017)
-- is replaced unchanged except for the verse_mastered / verse_retention_confirmed events.
-- RecitalEvidence.scoringVersion (1.5.0) needs no change: evidence keys aren't validated.
-- ──────────────────────────────────────────────────────────

-- Success-day lookups read a user's settlements of one passage.
create index activity_settlements_user_passage_idx on public.activity_settlements (user_id, passage_path)
  where passage_path is not null;

-- The edition a lesson, review or alarm recital practised.
create function private.recall_edition(activity_type text, request jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case activity_type
    when 'lesson' then request ->> 'edition'
    when 'review' then request ->> 'edition'
    when 'alarm_recital' then request #>> '{scripture,edition}'
  end;
$$;

-- True when a settled request is a successful unaided recall (score 0.9 or more).
-- Mirrors recallAttemptFromRequest + isUnaided + the success test in applyAttempt.
create function private.is_recall_success(activity_type text, request jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case activity_type
    when 'lesson' then
      request -> 'completed' = 'true'::jsonb
      and private.json_number(request -> 'unaidedRecallScore') >= 0.9
    when 'review' then
      request -> 'completed' = 'true'::jsonb
      and request -> 'passed' = 'true'::jsonb
      and private.json_number(request -> 'recallScore') >= 0.9
    when 'alarm_recital' then
      request #>> '{occurrence,kind}' = 'scheduled'
      and request ->> 'mode' = 'memory'
      and request ->> 'outcome' = 'recited_passed'
      and request #>> '{evidence,method}' in ('speech', 'typed')
      and private.json_number(request #> '{evidence,hintsUsed}') = 0
      and private.json_number(request #> '{evidence,score}') >= 0.9
      and request #>> '{scripture,passagePath}' is not null
  end, false);
$$;

-- Pays any bonus this settlement (already inserted, balance row locked) has just earned.
-- Returns { award: RewardLine[], milestones: Milestone[] } for the response.
create function private.award_mastery(uid uuid, session_id uuid, activity_type text, request jsonb,
  passage text, local_day date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  edition text := private.recall_edition(activity_type, request);
  days date[];
  day_count integer;
  retained boolean := false;
  i integer;
  kind text;
  rule public.reward_rules%rowtype;
  energy_cap integer := (private.config('energy_cap'))::integer;
  energy_gained integer;
  paid integer;
  award jsonb := '[]'::jsonb;
  milestones jsonb := '[]'::jsonb;
begin
  if edition is null or not private.is_recall_success(activity_type, request) then
    return jsonb_build_object('award', award, 'milestones', milestones);
  end if;

  select array_agg(distinct s.local_date order by s.local_date) into days
  from public.activity_settlements s
  where s.user_id = uid
    and s.passage_path = passage
    and private.recall_edition(s.activity_type, s.request) = edition
    and private.is_recall_success(s.activity_type, s.request);
  day_count := coalesce(array_length(days, 1), 0);

  -- Retained: from the second success day on, a gap of 14 or more days to the next one.
  for i in 2 .. day_count - 1 loop
    if days[i + 1] - days[i] >= 14 then
      retained := true;
      exit;
    end if;
  end loop;

  foreach kind in array array['verse_mastered', 'retention_confirmed'] loop
    continue when kind = 'verse_mastered' and day_count < 2;
    continue when kind = 'retention_confirmed' and not retained;
    select * into rule from public.reward_rules r where r.source = kind;
    -- Bonus energy is 0 in the rules today; if it is tuned up, the cap still holds (as in 015).
    select greatest(0, least(rule.energy, energy_cap - b.energy)) into energy_gained
      from public.user_balances b where b.user_id = uid;
    insert into public.reward_events (user_id, activity_session_id, source, subject, xp, energy, local_date)
    values (uid, session_id, kind, passage, rule.xp, energy_gained, local_day)
    on conflict (user_id, source, subject) where source in ('verse_mastered', 'retention_confirmed', 'pathway_completed')
    do nothing;
    get diagnostics paid = row_count;
    if paid > 0 then
      update public.user_balances b
        set xp_total = b.xp_total + rule.xp, energy = b.energy + energy_gained, updated_at = now()
        where b.user_id = uid;
      award := award || jsonb_build_object('source', kind, 'xp', rule.xp, 'energy', energy_gained);
      milestones := milestones || jsonb_build_object('kind', kind, 'value', passage);
    end if;
  end loop;
  return jsonb_build_object('award', award, 'milestones', milestones);
end;
$$;

-- The settlement body (015), with step 6b.
create or replace function private.settle_core(activity_type text, request jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  session_id uuid;
  body_hash text;
  existing public.activity_settlements%rowtype;
  stored_tz text;
  stored_tz_since timestamptz;
  device_tz text := request ->> 'deviceTimeZone';
  tz text;
  server_now timestamptz := private.server_now();
  sent_at timestamptz;
  completed_device timestamptz;
  completed timestamptz;
  skew interval;
  tolerance interval := make_interval(secs => (private.config('clock_skew_tolerance_seconds'))::integer);
  local_day date;
  within_offline_window boolean;
  reason text;
  qualifies boolean := false;
  passage text;
  version_ref text;
  content_version integer;
  occ jsonb;
  occ_id uuid;
  occ_kind text;
  occ_scheduled timestamptz;
  occ_row public.alarm_occurrences%rowtype;
  rule public.reward_rules%rowtype;
  bal public.user_balances%rowtype;
  energy_cap integer := (private.config('energy_cap'))::integer;
  energy_gained integer;
  award jsonb := '[]'::jsonb;
  milestones jsonb := '[]'::jsonb;
  streak_before jsonb;
  streak_after jsonb;
  level_before integer;
  level_after integer;
  stage_before integer;
  stage_after integer;
  record_response jsonb;
  bonus jsonb;
begin
  -- 1. Who, and is the body well formed? Nothing is written before this passes.
  if uid is null then
    perform private.reject('not_authenticated');
  end if;
  if jsonb_typeof(request) <> 'object' then
    perform private.reject('invalid_request');
  end if;
  if coalesce(split_part(request ->> 'schemaVersion', '.', 1), '') <> '1' then
    perform private.reject('schema_unsupported');
  end if;
  if not private.is_uuid(request ->> 'activitySessionId', true) then
    perform private.reject('invalid_id');
  end if;
  session_id := (request ->> 'activitySessionId')::uuid;
  if request ->> 'activityType' is distinct from activity_type then
    perform private.reject('invalid_request');
  end if;
  if not private.is_uuid(request ->> 'installationId') then
    perform private.reject('invalid_id');
  end if;
  sent_at := private.try_instant(request ->> 'clientSentAtUtc');
  completed_device := private.try_instant(request ->> 'completedAtUtc');
  if sent_at is null or completed_device is null
     or private.try_instant(request ->> 'startedAtUtc') is null
     or private.try_instant(request ->> 'clientCreatedAtUtc') is null
     or jsonb_typeof(request -> 'deviceTimeZone') is distinct from 'string'
     or jsonb_typeof(request -> 'appVersion') is distinct from 'string' then
    perform private.reject('invalid_request');
  end if;

  -- Per-type fields.
  if activity_type = 'alarm_recital' then
    occ := request -> 'occurrence';
    if jsonb_typeof(occ) is distinct from 'object'
       or coalesce(request ->> 'mode', '') not in ('memory', 'declare', 'normal')
       or private.alarm_outcome_rank(coalesce(request ->> 'outcome', '')) is null
       or coalesce(occ ->> 'kind', '') not in ('scheduled', 'test')
       or jsonb_typeof(occ -> 'snoozeCount') is distinct from 'number'
       or (occ ->> 'snoozeCount')::numeric < 0
       or jsonb_typeof(request -> 'evidence') is distinct from 'object'
       or (jsonb_typeof(request -> 'scripture') not in ('object', 'null')) then
      perform private.reject('invalid_request');
    end if;
    if not private.is_uuid(occ ->> 'occurrenceId') or not private.is_uuid(occ ->> 'alarmId') then
      perform private.reject('invalid_id');
    end if;
    occ_id := (occ ->> 'occurrenceId')::uuid;
    occ_kind := occ ->> 'kind';
    if occ_kind = 'scheduled' then
      if coalesce(occ ->> 'scheduledForUtc', '') !~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:00Z$' then
        perform private.reject('occurrence_mismatch');
      end if;
      occ_scheduled := private.try_instant(occ ->> 'scheduledForUtc');
      if occ_scheduled is null
         or private.alarm_occurrence_id((occ ->> 'alarmId')::uuid, occ_scheduled) <> occ_id then
        perform private.reject('occurrence_mismatch');
      end if;
    end if;
    passage := request #>> '{scripture,passagePath}';
    version_ref := request #>> '{scripture,contentVersionRef}';
  else
    if jsonb_typeof(request -> 'completed') is distinct from 'boolean' then
      perform private.reject('invalid_request');
    end if;
    if activity_type = 'review'
       and (jsonb_typeof(request -> 'wasScheduled') is distinct from 'boolean'
            or jsonb_typeof(request -> 'passed') is distinct from 'boolean') then
      perform private.reject('invalid_request');
    end if;
    if activity_type = 'confession' and coalesce(request ->> 'mode', '') not in ('spoken', 'silent', 'read') then
      perform private.reject('invalid_request');
    end if;
    passage := request ->> 'passagePath';
    version_ref := request ->> 'contentVersionRef';
    if passage is null or version_ref is null then
      perform private.reject('invalid_request');
    end if;
  end if;

  -- Content must exist: the passage, its unit version, and the passage inside that unit.
  if passage is not null or version_ref is not null then
    if passage is null or version_ref is null
       or version_ref !~ '^[a-z0-9]+(-[a-z0-9]+)*/unit-[0-9]{2}@[1-9][0-9]*$'
       or split_part(passage, '/', 1) || '/' || split_part(passage, '/', 2) <> split_part(version_ref, '@', 1)
       or not exists (select 1 from public.content_passages p where p.passage_path = passage)
       or not exists (select 1 from public.content_unit_versions v
                      where v.pathway_slug = split_part(version_ref, '/', 1)
                        and v.unit_slug = split_part(split_part(version_ref, '@', 1), '/', 2)
                        and v.version = split_part(version_ref, '@', 2)::integer) then
      perform private.reject('unknown_content');
    end if;
    content_version := split_part(version_ref, '@', 2)::integer;
  end if;

  -- 2. One writer per user: create and lock the balance row.
  insert into public.users (id) values (uid) on conflict (id) do nothing;
  insert into public.user_balances (user_id) values (uid) on conflict (user_id) do nothing;
  select * into bal from public.user_balances where user_id = uid for update;
  select u.time_zone, u.time_zone_since into stored_tz, stored_tz_since from public.users u where u.id = uid;

  -- 3. Idempotency: the session id decides.
  body_hash := encode(sha256(convert_to((request - 'clientSentAtUtc')::text, 'UTF8')), 'hex');
  select * into existing from public.activity_settlements where activity_session_id = session_id;
  if found then
    if existing.user_id <> uid or existing.body_sha256 <> body_hash then
      perform private.reject('session_conflict');
    end if;
    streak_after := private.current_streak(uid);
    return existing.response || jsonb_build_object(
      'replayed', true,
      'milestones', '[]'::jsonb,
      'balances', private.balances_json(uid),
      'streak', streak_after,
      'companion', jsonb_build_object(
        'activeDaysTotal', (streak_after ->> 'activeDaysTotal')::integer,
        'growthStage', private.growth_stage_for((streak_after ->> 'activeDaysTotal')::integer)));
  end if;

  -- 4. Clock skew, attribution and the offline window.
  skew := server_now - sent_at;
  if abs(extract(epoch from skew)) <= extract(epoch from tolerance) then
    skew := interval '0';
  end if;
  completed := completed_device + skew;
  if completed > server_now + tolerance then
    perform private.reject('future_timestamp');
  end if;
  tz := case
    when private.is_valid_time_zone(device_tz) then device_tz
    when stored_tz is not null then stored_tz
    else 'UTC' end;
  local_day := private.local_date_of(least(completed, server_now), tz);
  within_offline_window := server_now - completed <= make_interval(days => (private.config('offline_reward_window_days'))::integer);

  -- 5. Eligibility (before any write, so a rejection here leaves nothing behind).
  if activity_type = 'alarm_recital' then
    select * into occ_row from public.alarm_occurrences where occurrence_id = occ_id for update;
    if found and occ_row.user_id <> uid then
      perform private.reject('session_conflict');
    end if;
    if occ_kind = 'test' then
      reason := 'test_alarm';
    elsif request ->> 'mode' = 'normal' then
      reason := 'normal_alarm';
    elsif request ->> 'outcome' not in ('recited_passed', 'declared') then
      reason := 'outcome_not_qualifying';
    elsif not within_offline_window then
      reason := 'outside_offline_window';
    elsif completed - occ_scheduled > make_interval(secs => (private.config('alarm_completion_window_seconds'))::integer) then
      reason := 'outside_alarm_window';
    else
      qualifies := true;
      if occ_row.rewarded then
        reason := 'already_rewarded_occurrence';
      end if;
    end if;
  elsif not (request ->> 'completed')::boolean then
    reason := 'not_completed';
  elsif activity_type = 'review' and not (request ->> 'wasScheduled')::boolean then
    qualifies := within_offline_window;
    reason := case when within_offline_window then 'not_scheduled_review' else 'outside_offline_window' end;
  elsif not within_offline_window then
    reason := 'outside_offline_window';
  else
    qualifies := true;
  end if;

  select * into rule from public.reward_rules r where r.source = activity_type;
  if reason is null and rule.daily_cap is not null
     and (select count(*) from public.reward_events e
          where e.user_id = uid and e.source = activity_type and e.local_date = local_day) >= rule.daily_cap then
    reason := 'daily_cap_reached';
  end if;

  -- The stored zone follows the device, by completion time (a late sync never moves it back).
  if tz = device_tz and (stored_tz_since is null or completed >= stored_tz_since) then
    update public.users set time_zone = tz, time_zone_since = completed where id = uid;
  end if;

  streak_before := private.current_streak(uid);
  level_before := private.level_for_xp(bal.xp_total);
  stage_before := private.growth_stage_for((streak_before ->> 'activeDaysTotal')::integer);

  -- 6. Record and apply, in one transaction.
  insert into public.activity_settlements (activity_session_id, user_id, activity_type, installation_id, body_sha256,
    request, local_date, time_zone, completed_at, rewarded, not_rewarded_reason, passage_path, content_version, occurrence_id)
  values (session_id, uid, activity_type, (request ->> 'installationId')::uuid, body_hash,
    request, local_day, tz, completed, reason is null, reason, passage, content_version,
    case when activity_type = 'alarm_recital' then occ_id end)
  on conflict (activity_session_id) do nothing;
  if not found then
    -- Settled concurrently under another user's lock: never reveal or reuse it.
    perform private.reject('session_conflict');
  end if;

  if activity_type = 'alarm_recital' and occ_kind = 'scheduled' then
    insert into public.alarm_occurrences as o (occurrence_id, user_id, alarm_id, scheduled_for, outcome, mode, snooze_count)
    values (occ_id, uid, (occ ->> 'alarmId')::uuid, occ_scheduled, request ->> 'outcome', request ->> 'mode',
            (occ ->> 'snoozeCount')::integer)
    on conflict (occurrence_id) do update set
      outcome = case when private.alarm_outcome_rank(excluded.outcome) < private.alarm_outcome_rank(o.outcome)
                     then excluded.outcome else o.outcome end,
      mode = case when private.alarm_outcome_rank(excluded.outcome) < private.alarm_outcome_rank(o.outcome)
                  then excluded.mode else o.mode end,
      snooze_count = greatest(o.snooze_count, excluded.snooze_count),
      last_settled_at = now();
  end if;

  if reason is null then
    energy_gained := least(rule.energy, energy_cap - bal.energy);
    insert into public.reward_events (user_id, activity_session_id, source, xp, energy, local_date)
    values (uid, session_id, activity_type, rule.xp, energy_gained, local_day);
    update public.user_balances
      set xp_total = xp_total + rule.xp, energy = energy + energy_gained, updated_at = now()
      where user_id = uid
      returning * into bal;
    award := jsonb_build_array(jsonb_build_object('source', activity_type, 'xp', rule.xp, 'energy', energy_gained));
    if activity_type = 'alarm_recital' then
      update public.alarm_occurrences set rewarded = true, rewarded_session_id = session_id
      where occurrence_id = occ_id;
    end if;
  end if;

  -- 6b. Mastery and retention bonuses (021, settlement 1.5.0): once per user, kind and passage.
  if passage is not null then
    bonus := private.award_mastery(uid, session_id, activity_type, request, passage, local_day);
    award := award || (bonus -> 'award');
    milestones := milestones || (bonus -> 'milestones');
    select * into bal from public.user_balances where user_id = uid;
  end if;

  if qualifies then
    insert into public.user_daily_activity (user_id, local_date, time_zone, day_start, first_activity_session_id)
    values (uid, local_day, tz, private.start_of_local_day(local_day, tz), session_id)
    on conflict (user_id, local_date) do nothing;
  end if;

  -- 7. Streak, milestones (first reached by this session only) and the response.
  streak_after := private.current_streak(uid);
  perform private.store_streak(uid, streak_after);
  level_after := private.level_for_xp(bal.xp_total);
  stage_after := private.growth_stage_for((streak_after ->> 'activeDaysTotal')::integer);

  if (streak_after ->> 'current')::integer > (streak_before ->> 'current')::integer
     and private.config('streak_milestones') @> to_jsonb((streak_after ->> 'current')::integer) then
    milestones := milestones || jsonb_build_object('kind', 'streak_milestone', 'value', (streak_after ->> 'current')::integer);
  end if;
  if level_after > level_before then
    milestones := milestones || jsonb_build_object('kind', 'level_up', 'value', level_after);
  end if;
  if stage_after > stage_before then
    milestones := milestones || jsonb_build_object('kind', 'growth_stage_up', 'value', stage_after);
  end if;

  record_response := jsonb_build_object(
    'status', 'settled',
    'activitySessionId', session_id,
    'replayed', false,
    'localDate', to_char(local_day, 'YYYY-MM-DD'),
    'timeZone', tz,
    'rewarded', reason is null and jsonb_array_length(award) > 0,
    'notRewardedReason', reason,
    'award', award,
    'milestones', milestones,
    'settledAtUtc', private.utc_instant_text(server_now));
  update public.activity_settlements set response = record_response where activity_session_id = session_id;

  return record_response || jsonb_build_object(
    'balances', private.balances_json(uid),
    'streak', streak_after,
    'companion', jsonb_build_object(
      'activeDaysTotal', (streak_after ->> 'activeDaysTotal')::integer,
      'growthStage', stage_after));
end;
$$;

-- The settlement outbox trigger (017), with the two mastery events.
create or replace function private.outbox_on_settlement()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base jsonb := private.settlement_event_base(new);
  r jsonb := new.request;
  resp jsonb := new.response;
  sid text := new.activity_session_id::text;
  streak_current integer;
  award_xp integer;
  award_energy integer;
  settled jsonb;
  content jsonb;
  run public.adventure_runs%rowtype;
  m jsonb;
begin
  streak_current := (private.current_streak(new.user_id) ->> 'current')::integer;
  award_xp := coalesce((select sum((a ->> 'xp')::integer) from jsonb_array_elements(resp -> 'award') a), 0);
  award_energy := coalesce((select sum((a ->> 'energy')::integer) from jsonb_array_elements(resp -> 'award') a), 0);
  settled := jsonb_build_object(
    'rewarded', new.rewarded,
    'not_rewarded_reason', coalesce(new.not_rewarded_reason, 'none'),
    'xp_awarded', award_xp,
    'energy_awarded', greatest(award_energy, 0),
    'streak_current', streak_current);
  content := jsonb_build_object('passage_path', new.passage_path, 'content_version', new.content_version);

  if new.activity_type = 'alarm_recital' then
    -- Test rings never produce an event (invariant 2).
    if r #>> '{occurrence,kind}' = 'scheduled' then
      perform private.emit(new.user_id, 'alarm_recital_settled', sid || '|alarm_recital_settled', new.completed_at,
        base || settled || content || jsonb_build_object(
          'mode', r ->> 'mode',
          'outcome', r ->> 'outcome',
          'snooze_count', private.json_number(r #> '{occurrence,snoozeCount}'),
          'evidence_method', r #>> '{evidence,method}',
          'score', round(private.json_number(r #> '{evidence,score}'), 2),
          'scored_offline', private.json_boolean(r #> '{evidence,scoredOffline}'),
          'attempts', private.json_number(r #> '{evidence,attempts}'),
          'hints_used', private.json_number(r #> '{evidence,hintsUsed}'),
          'minutes_after_scheduled',
            round(extract(epoch from new.completed_at - (r #>> '{occurrence,scheduledForUtc}')::timestamptz) / 60),
          'edition', r #>> '{scripture,edition}'));
    end if;
  elsif new.activity_type = 'lesson' then
    perform private.emit(new.user_id, 'lesson_settled', sid || '|lesson_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'completed', private.json_boolean(r -> 'completed'),
        'exercises_completed', private.json_number(r -> 'exercisesCompleted'),
        'exercises_total', private.json_number(r -> 'exercisesTotal'),
        'hints_used', private.json_number(r -> 'hintsUsed'),
        'unaided_recall_score', round(private.json_number(r -> 'unaidedRecallScore'), 2)));
  elsif new.activity_type = 'review' then
    perform private.emit(new.user_id, 'review_settled', sid || '|review_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'was_scheduled', private.json_boolean(r -> 'wasScheduled'),
        'completed', private.json_boolean(r -> 'completed'),
        'passed', private.json_boolean(r -> 'passed'),
        'recall_score', round(private.json_number(r -> 'recallScore'), 2),
        'hints_used', private.json_number(r -> 'hintsUsed')));
  elsif new.activity_type = 'confession' then
    -- Confessions are never scored (design question 8).
    perform private.emit(new.user_id, 'confession_settled', sid || '|confession_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'mode', r ->> 'mode',
        'completed', private.json_boolean(r -> 'completed')));
  elsif new.activity_type = 'adventure_step' then
    select * into run from public.adventure_runs a
      where a.start_session_id = new.activity_session_id or a.claim_session_id = new.activity_session_id;
    if run.adventure_run_id is not null then
      if run.start_session_id = new.activity_session_id then
        perform private.emit(new.user_id, 'adventure_started', sid || '|adventure_started', new.completed_at,
          base || jsonb_build_object(
            'adventure_kind', run.kind, 'energy_spent', greatest(-award_energy, 0), 'flight_class', run.flight_class,
            'region', run.region_key, 'narrative_version', run.narrative_version, 'template_id', run.template_id));
      else
        perform private.emit(new.user_id, 'adventure_claimed', sid || '|adventure_claimed', new.completed_at,
          base || jsonb_build_object(
            'adventure_kind', run.kind, 'region', run.region_key, 'narrative_version', run.narrative_version,
            'template_id', run.template_id,
            'minutes_after_return', greatest(0, round(extract(epoch from run.claimed_at - run.returns_at) / 60))));
      end if;
    end if;
  end if;

  -- Milestones first reached by this settlement (the response lists each once; replays list none).
  for m in select * from jsonb_array_elements(coalesce(resp -> 'milestones', '[]'::jsonb)) loop
    if m ->> 'kind' = 'streak_milestone' then
      perform private.emit(new.user_id, 'streak_milestone_reached', sid || '|streak_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('streak_length', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'level_up' then
      perform private.emit(new.user_id, 'level_reached', sid || '|level_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('level', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'growth_stage_up' then
      perform private.emit(new.user_id, 'growth_stage_reached', sid || '|growth_stage_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('growth_stage', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'story_milestone' then
      perform private.emit(new.user_id, 'story_milestone_reached', sid || '|story_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object(
          'milestone', m ->> 'value', 'region', run.region_key, 'narrative_version', run.narrative_version));
    elsif m ->> 'kind' = 'verse_mastered' then
      perform private.emit(new.user_id, 'verse_mastered', sid || '|verse_mastered|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('passage_path', m ->> 'value'));
    elsif m ->> 'kind' = 'retention_confirmed' then
      perform private.emit(new.user_id, 'verse_retention_confirmed', sid || '|verse_retention_confirmed|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('passage_path', m ->> 'value'));
    end if;
  end loop;
  return null;
exception when others then
  raise warning 'analytics outbox (settlement) skipped: % (%)', sqlstate, sqlerrm;
  return null;
end;
$$;

revoke all on function private.recall_edition(text, jsonb) from public, anon, authenticated;
revoke all on function private.is_recall_success(text, jsonb) from public, anon, authenticated;
revoke all on function private.award_mastery(uuid, uuid, text, jsonb, text, date) from public, anon, authenticated;
revoke all on function private.settle_core(text, jsonb) from public, anon, authenticated;
revoke all on function private.outbox_on_settlement() from public, anon, authenticated;
