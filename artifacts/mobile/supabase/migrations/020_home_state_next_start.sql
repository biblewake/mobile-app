-- ──────────────────────────────────────────────────────────
-- 020 Home state: nextStart (BW-G2-01, settlement contract 1.4.0)
--
-- get_home_state() (019) gains nextStart: the server's own dry run of the flight start rules
-- (private.decide_start, flight contract §5.3) for the next flight, so the client never
-- re-implements them. The next flight is the intro until intro_claimed, then a standard
-- flight; "today" is the server's date in the user's stored time zone (UTC before the first
-- activity). Read-only, like the rest of get_home_state().
-- ──────────────────────────────────────────────────────────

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
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  progress := private.story_progress(uid);
  balances := private.balances_json(uid);
  select * into run from public.adventure_runs a where a.user_id = uid and a.claimed_at is null;
  next_kind := case when progress -> 'claimedMilestones' ? 'intro_claimed' then 'standard' else 'intro' end;
  decision := private.decide_start(
    uid, next_kind, null,
    private.local_date_of(server_now, coalesce((select u.time_zone from public.users u where u.id = uid), 'UTC')),
    (balances ->> 'energy')::integer);
  return jsonb_build_object(
    'serverNowUtc', private.utc_instant_text(server_now),
    'balances', balances,
    'streak', private.current_streak(uid),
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
      'completedStandardFlights', (progress ->> 'completedStandardFlights')::integer));
end;
$$;

revoke all on function private.get_home_state() from public, anon;
grant execute on function private.get_home_state() to authenticated;
