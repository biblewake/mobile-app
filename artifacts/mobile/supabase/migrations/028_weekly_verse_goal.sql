-- ──────────────────────────────────────────────────────────
-- 028 Weekly verse goal (V3 Wave 1, settlement contract 1.9.0)
--
-- A person may choose to master 1, 3, 5 or 7 passages a week. Null means not chosen yet.
--
--   * users.weekly_verse_goal: the choice. Readable by its owner through the existing users policy;
--     not in the client column grants (015), so only set_weekly_verse_goal() changes it.
--   * private.weekly_goal(): the goal, the Monday the current week starts on, and how many passages
--     were FIRST mastered in it. A first mastery is the `verse_mastered` row settlement (021) writes
--     to reward_events once per user and passage, on the user's local date. Nothing is re-derived
--     here, so a passage of several verses counts once, a later weak recall never lowers the
--     number, and relearning never adds to it.
--   * get_home_state() (026) is replaced unchanged except that it also returns `weeklyGoal`.
--
-- Weeks run Monday to Sunday in the user's stored time zone: the same local "today" the streak uses.
-- Additive only: no existing column, row or response field changes.
-- ──────────────────────────────────────────────────────────

alter table public.users
  add column weekly_verse_goal smallint
    constraint users_weekly_verse_goal_check check (weekly_verse_goal in (1, 3, 5, 7));

-- WeeklyGoal { goal, masteredThisWeek, weekStart } for the week that contains `today`.
create function private.weekly_goal(uid uuid, today date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  -- date_trunc('week') starts on Monday (ISO 8601).
  with week as (select date_trunc('week', today::timestamp)::date as starts)
  select jsonb_build_object(
    'goal', (select u.weekly_verse_goal from public.users u where u.id = uid),
    'masteredThisWeek', (
      select count(*)
      from public.reward_events e
      where e.user_id = uid
        and e.source = 'verse_mastered'
        and e.local_date >= week.starts
        and e.local_date < week.starts + 7),
    'weekStart', to_char(week.starts, 'YYYY-MM-DD'))
  from week;
$$;

-- SetWeeklyVerseGoalRequest { goal } -> SetWeeklyVerseGoalResponse. Repeating a call is harmless.
create function private.set_weekly_verse_goal(request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  chosen numeric;
begin
  if uid is null then
    return jsonb_build_object('status', 'rejected', 'error', 'not_authenticated');
  end if;
  if jsonb_typeof(request -> 'goal') is distinct from 'number' then
    return jsonb_build_object('status', 'rejected', 'error', 'invalid_goal');
  end if;
  chosen := (request ->> 'goal')::numeric;
  if chosen not in (1, 3, 5, 7) then
    return jsonb_build_object('status', 'rejected', 'error', 'invalid_goal');
  end if;
  insert into public.users (id) values (uid) on conflict (id) do nothing;
  update public.users set weekly_verse_goal = chosen::smallint
    where id = uid and weekly_verse_goal is distinct from chosen::smallint;
  return jsonb_build_object('status', 'saved', 'weeklyGoal',
    private.weekly_goal(uid, (private.current_streak(uid) ->> 'asOfLocalDate')::date));
end;
$$;

create function public.set_weekly_verse_goal(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.set_weekly_verse_goal(request) $$;

-- get_home_state (026), with `weeklyGoal`.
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
    || jsonb_build_object('journey', private.journey_summary(private.journey_state(uid)))
    -- 1.9.0 (028): the weekly goal and this week's first masteries.
    || jsonb_build_object('weeklyGoal', private.weekly_goal(uid, today));
end;
$$;

revoke all on function private.weekly_goal(uuid, date) from public, anon, authenticated;
revoke all on function private.set_weekly_verse_goal(jsonb) from public, anon;
grant execute on function private.set_weekly_verse_goal(jsonb) to authenticated;
revoke all on function public.set_weekly_verse_goal(jsonb) from public, anon;
grant execute on function public.set_weekly_verse_goal(jsonb) to authenticated;
revoke all on function private.get_home_state() from public, anon;
grant execute on function private.get_home_state() to authenticated;
