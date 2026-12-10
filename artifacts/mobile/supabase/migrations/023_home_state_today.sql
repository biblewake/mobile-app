-- ──────────────────────────────────────────────────────────
-- 023 Home state: today's pillars (BW-G2-07, settlement contract 1.7.0)
--
-- get_home_state() (019, 020) gains `today`: whether each Scripture pillar has a qualifying
-- settled activity on the user's current local date, for Home's daily goal rings.
--   today = { localDate, wake, memorize, confess }
--   localDate = streak.asOfLocalDate (the same "today" as the streak pill)
--   wake      = a qualifying alarm recital
--   memorize  = a qualifying lesson or review
--   confess   = a qualifying confession
--
-- "Qualifying" is settlement's own decision (the streak contract's "counts" column), read back
-- from what settlement stores: rewarded, or not rewarded only because of a cap, an already
-- rewarded occurrence or an unscheduled review (private.settlement_qualifies). It is never
-- re-derived from the request, so a lit ring always agrees with the streak. Test alarms,
-- normal alarms, failed or missed recitals, safe stops, uncompleted sessions and anything
-- outside the offline or alarm windows don't count.
--
-- get_home_state is copied exactly from 020 (checked against the live definition); only the
-- `today` lines are new. Read-only, like the rest of it. Uses the existing
-- activity_settlements (user_id, local_date) index.
-- ──────────────────────────────────────────────────────────

-- True when a stored settlement counted toward the streak. Mirrors private.settle (021):
-- `qualifies` is true exactly when the reason is null (rewarded) or one of these three.
create or replace function private.settlement_qualifies(rewarded boolean, not_rewarded_reason text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(rewarded, false)
      or coalesce(not_rewarded_reason in ('daily_cap_reached', 'already_rewarded_occurrence', 'not_scheduled_review'), false);
$$;

revoke all on function private.settlement_qualifies(boolean, text) from public, anon, authenticated;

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
        and private.settlement_qualifies(s.rewarded, s.not_rewarded_reason)));
end;
$$;

revoke all on function private.get_home_state() from public, anon;
grant execute on function private.get_home_state() to authenticated;
