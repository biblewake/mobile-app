-- ──────────────────────────────────────────────────────────
-- 026 Journey by Scripture-active days (G3.5, D-031, settlement contract 1.8.0)
--
-- Journey milestones progress by Scripture-active days, with no energy and no timers. A
-- Scripture-active day is a row in user_daily_activity: the streak's own record, written by
-- settlement only for a qualifying activity (private.settlement_qualifies, #69). Grace days are not
-- activity and never count. Counting is cumulative and all time: milestone k is reached when the
-- user's active days reach the sum of required_days up to k. Missed days never take progress away.
--
--   * journey_milestones: the config (chapter = story region, required days, reward, text key)
--   * user_journey_milestones: one row per user and milestone, awarded once, reward recorded with it
--   * settle_core (021) is replaced unchanged except for step 6c: every qualifying settlement
--     awards any milestone now due (idempotent; also catches up anyone already past a threshold)
--   * get_journey(): chapters and milestones with progress; get_home_state() gains `journey`
--
-- The flight paths stay as they are (adventure_runs, story_milestones, flight_rules, energy,
-- decide_start, nextStart, settle_adventure_step): nothing here requires them, and they are
-- retired in a later migration once the redesigned app stops calling them.
-- ──────────────────────────────────────────────────────────

-- The milestones, in story order. Released ones (story_releases) are awarded and shown.
create table public.journey_milestones (
  milestone         text primary key check (milestone ~ '^[a-z]+(_[a-z]+)*$'),
  position          smallint not null unique check (position >= 1),
  region_key        text not null references public.story_regions(region_key),
  required_days     integer not null check (required_days >= 1),
  release           text not null check (release in ('R1','P1','P2')),
  title_key         text not null,
  reward_item_id    text check (reward_item_id ~ '^collectible\.[a-z0-9]+(-[a-z0-9]+)*$'),
  story_template_id text
);
create index journey_milestones_region_idx on public.journey_milestones (region_key);

-- Release 1: the Ark chapter, 3 + 4 + 7 days (3, 7 and 14 in total). Founder-tunable; the
-- titles are placeholder i18n keys until the founder reviews the text.
insert into public.journey_milestones (milestone, position, region_key, required_days, release, title_key, reward_item_id) values
  ('signs_of_hope', 1, 'ark', 3, 'R1', 'journey.milestone.signs_of_hope.title', 'collectible.leaf'),
  ('land_in_sight', 2, 'ark', 4, 'R1', 'journey.milestone.land_in_sight.title', 'collectible.white-feather'),
  ('place_to_rest', 3, 'ark', 7, 'R1', 'journey.milestone.place_to_rest.title', 'collectible.golden-drop');

create table public.user_journey_milestones (
  user_id               uuid not null references public.users(id) on delete cascade,
  milestone             text not null references public.journey_milestones(milestone),
  reached_at            timestamptz not null,
  local_date            date not null,
  active_days           integer not null check (active_days >= 1),
  reward_item_id        text,
  settlement_session_id uuid not null references public.activity_settlements(activity_session_id) on delete cascade,
  primary key (user_id, milestone)
);
create index user_journey_milestones_milestone_idx on public.user_journey_milestones (milestone);
create index user_journey_milestones_session_idx on public.user_journey_milestones (settlement_session_id);

alter table public.journey_milestones      enable row level security;
alter table public.user_journey_milestones enable row level security;
create policy "Read journey milestones" on public.journey_milestones for select to authenticated using (true);
create policy "Read own journey milestones" on public.user_journey_milestones for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.journey_milestones, public.user_journey_milestones from anon, authenticated;
grant select on public.journey_milestones, public.user_journey_milestones to authenticated;

-- Awards every released milestone the user's active days now reach and that isn't awarded yet.
-- Called by settle_core after a qualifying settlement (balance row locked, so one writer per user).
-- Returns the new Milestone entries for the response.
create function private.award_journey_milestones(uid uuid, session_id uuid, local_day date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  active integer := (select count(*) from public.user_daily_activity d where d.user_id = uid);
  releases text[] := private.story_releases();
  cumulative integer := 0;
  rule public.journey_milestones%rowtype;
  awarded jsonb := '[]'::jsonb;
  paid integer;
begin
  for rule in select * from public.journey_milestones order by position loop
    continue when not rule.release = any (releases);
    cumulative := cumulative + rule.required_days;
    exit when active < cumulative;
    insert into public.user_journey_milestones (user_id, milestone, reached_at, local_date, active_days, reward_item_id, settlement_session_id)
    values (uid, rule.milestone, private.server_now(), local_day, active, rule.reward_item_id, session_id)
    on conflict (user_id, milestone) do nothing;
    get diagnostics paid = row_count;
    if paid > 0 then
      awarded := awarded || jsonb_build_object('kind', 'journey_milestone', 'value', rule.milestone);
    end if;
  end loop;
  return awarded;
end;
$$;

-- JourneyState for one user: chapters in story order with their milestones and progress.
create function private.journey_state(uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with active as (select count(*)::integer as n from public.user_daily_activity d where d.user_id = uid),
  ms as (
    select m.*,
           m.release = any (private.story_releases()) as released,
           sum(case when m.release = any (private.story_releases()) then m.required_days else 0 end)
             over (order by m.position) as cumulative,
           u.reached_at, u.reward_item_id as awarded_item
    from public.journey_milestones m
    left join public.user_journey_milestones u on u.user_id = uid and u.milestone = m.milestone
  ),
  current_ms as (select min(position) as pos from ms where released and reached_at is null),
  prog as (
    select ms.*,
           greatest(0, least(ms.required_days, (select n from active) - (ms.cumulative - ms.required_days))) as days_done
    from ms
  )
  select jsonb_build_object(
    'activeDaysTotal', (select n from active),
    'current', (select milestone from prog where position = (select pos from current_ms)),
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object(
        'regionKey', g.region_key,
        'position', g.position,
        'release', g.release,
        'titleKey', g.title_key,
        'sceneAssetId', g.scene_asset_id,
        'state', case
          when not g.release = any (private.story_releases()) then 'locked_release'
          when exists (select 1 from prog x where x.region_key = g.region_key and x.position = (select pos from current_ms)) then 'current'
          when exists (select 1 from prog x where x.region_key = g.region_key and x.released)
               and not exists (select 1 from prog x where x.region_key = g.region_key and x.released and x.reached_at is null) then 'completed'
          else 'upcoming' end,
        'milestones', coalesce((
          select jsonb_agg(jsonb_build_object(
            'milestone', x.milestone,
            'position', x.position,
            'titleKey', x.title_key,
            'released', x.released,
            'daysRequired', x.required_days,
            'daysDone', case when x.reached_at is not null then x.required_days when x.released then x.days_done else 0 end,
            'reachedAtUtc', case when x.reached_at is null then null else private.utc_instant_text(x.reached_at) end,
            'rewardItemId', x.reward_item_id,
            'storyTemplateId', x.story_template_id) order by x.position)
          from prog x where x.region_key = g.region_key), '[]'::jsonb))
        order by g.position)
      from public.story_regions g), '[]'::jsonb));
$$;

-- Home's one-line view of the journey: the next unreached released milestone.
create function private.journey_summary(state jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'chapter', c ->> 'regionKey',
      'milestone', m ->> 'milestone',
      'titleKey', m ->> 'titleKey',
      'daysDone', (m ->> 'daysDone')::integer,
      'daysRequired', (m ->> 'daysRequired')::integer,
      'allReached', false)
    from jsonb_array_elements(state -> 'chapters') c, jsonb_array_elements(c -> 'milestones') m
    where m ->> 'milestone' = state ->> 'current'),
    jsonb_build_object('chapter', null, 'milestone', null, 'titleKey', null, 'daysDone', 0, 'daysRequired', 0,
      'allReached', jsonb_array_length(state -> 'chapters') > 0));
$$;

create function private.get_journey()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return private.journey_state(uid)
    || jsonb_build_object('serverNowUtc', private.utc_instant_text(private.server_now()));
end;
$$;

create function public.get_journey() returns jsonb
  language sql stable security invoker set search_path = '' as $$ select private.get_journey() $$;

-- The settlement body (021), with step 6c.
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
    -- 6c. Journey milestones by Scripture-active days (026, settlement 1.8.0, D-031): once each.
    milestones := milestones || private.award_journey_milestones(uid, session_id, local_day);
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

-- get_home_state (023), with `journey`.
create or replace function private.get_home_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  server_now timestamptz := private.server_now();
  progress jsonb;
  run public.adventure_runs%rowtype;
  balances jsonb;
  next_kind text;
  decision jsonb;
  streak jsonb;
  today date;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  progress := private.story_progress(uid);
  balances := private.balances_json(uid);
  streak := private.current_streak(uid);
  today := (streak ->> 'asOfLocalDate')::date;
  select * into run from public.adventure_runs a where a.user_id = uid and a.claimed_at is null;
  next_kind := case when progress -> 'claimedMilestones' ? 'intro_claimed' then 'standard' else 'intro' end;
  decision := private.decide_start(
    uid, next_kind, null,
    private.local_date_of(server_now, coalesce((select u.time_zone from public.users u where u.id = uid), 'UTC')),
    (balances ->> 'energy')::integer);
  return jsonb_build_object(
    'serverNowUtc', private.utc_instant_text(server_now),
    'balances', balances,
    'streak', streak,
    'activeRun', case when run.adventure_run_id is null then null else private.run_json(run) end,
    'activeRunState', case
      when run.adventure_run_id is null then null
      when server_now >= run.returns_at then 'ready'
      else 'in_progress' end,
    'nextStart', case
      when (decision ->> 'ok')::boolean then jsonb_build_object('ok', true, 'kind', next_kind)
      else jsonb_build_object('ok', false, 'reason', decision ->> 'reason') end,
    'story', jsonb_build_object(
      'claimedMilestones', progress -> 'claimedMilestones',
      'unlockedRegions', coalesce((
        select jsonb_agg(r.region_key order by r.position)
        from public.story_regions r
        where r.release = any (private.story_releases())
          and (r.unlocked_by is null or progress -> 'claimedMilestones' ? r.unlocked_by)), '[]'::jsonb),
      'completedStandardFlights', (progress ->> 'completedStandardFlights')::integer),
    'today', (
      select jsonb_build_object(
        'localDate', to_char(today, 'YYYY-MM-DD'),
        'wake', coalesce(bool_or(s.activity_type = 'alarm_recital'), false),
        'memorize', coalesce(bool_or(s.activity_type in ('lesson', 'review')), false),
        'confess', coalesce(bool_or(s.activity_type = 'confession'), false))
      from public.activity_settlements s
      where s.user_id = uid
        and s.local_date = today
        and s.activity_type in ('alarm_recital', 'lesson', 'review', 'confession')
        and private.settlement_qualifies(s.rewarded, s.not_rewarded_reason)))
    -- 1.8.0 (026, D-031): the next Journey milestone by Scripture-active days.
    || jsonb_build_object('journey', private.journey_summary(private.journey_state(uid)));
end;
$$;

revoke all on function private.award_journey_milestones(uuid, uuid, date) from public, anon, authenticated;
revoke all on function private.journey_state(uuid) from public, anon, authenticated;
revoke all on function private.journey_summary(jsonb) from public, anon, authenticated;
revoke all on function private.settle_core(text, jsonb) from public, anon, authenticated;
revoke all on function private.get_journey() from public, anon;
grant execute on function private.get_journey() to authenticated;
revoke all on function public.get_journey() from public, anon;
grant execute on function public.get_journey() to authenticated;
revoke all on function private.get_home_state() from public, anon;
grant execute on function private.get_home_state() to authenticated;
