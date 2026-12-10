-- ──────────────────────────────────────────────────────────
-- 019 Server clock and Home state (BW-G2-01, settlement contract 1.3.0)
--
-- For the flight engine (BW-G2-06), which must tell "in flight" from "back" by the server
-- clock, never the device's:
--   * every settled response carries serverNowUtc (a replay gets the current time;
--     settledAtUtc stays the first settlement's)
--   * get_home_state(): read-only HomeState: balances, streak, the unclaimed flight and its
--     state by the server clock, story progress and serverNowUtc
-- ──────────────────────────────────────────────────────────

-- The entry point (017) again: settled responses gain serverNowUtc. The stored response in
-- activity_settlements is unchanged; the field is added on the way out, replays included.
create or replace function private.settle(activity_type text, request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code text;
  detail text;
  response jsonb;
  uid uuid := auth.uid();
begin
  if activity_type = 'adventure_step' then
    response := private.settle_adventure_core(request);
  else
    response := private.settle_core(activity_type, request);
  end if;
  return response || jsonb_build_object('serverNowUtc', private.utc_instant_text(private.server_now()));
exception when others then
  if sqlerrm like 'settle:%' then
    code := split_part(sqlerrm, ':', 2);
    detail := nullif(split_part(sqlerrm, ':', 3), '');
  else
    raise warning 'settle_% failed: % (%)', activity_type, sqlstate, sqlerrm;
    code := 'server_error';
  end if;
  response := jsonb_build_object(
    'status', 'rejected',
    'activitySessionId', case when jsonb_typeof(request) = 'object' then request ->> 'activitySessionId' end,
    'error', code,
    'retryable', code in ('not_authenticated', 'server_error'));
  if detail is not null then
    response := response || jsonb_build_object('notEligibleReason', detail);
  end if;
  if code not in ('not_authenticated', 'server_error') and uid is not null
     and private.is_uuid(response ->> 'activitySessionId')
     and exists (select 1 from public.users u where u.id = uid) then
    begin
      perform private.emit(uid, 'settlement_rejected', (response ->> 'activitySessionId') || '|settlement_rejected',
        private.server_now(), jsonb_build_object(
          'app_version', request ->> 'appVersion', 'platform', null, 'local_date', null, 'time_zone', null,
          'activity_type', activity_type, 'settle_delay_minutes', null, 'error', code));
    exception when others then
      raise warning 'analytics outbox (rejection) skipped: % (%)', sqlstate, sqlerrm;
    end;
  end if;
  return response;
end;
$$;

-- HomeState for the signed-in user. Read-only: nothing is created or changed.
create function private.get_home_state()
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
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  progress := private.story_progress(uid);
  select * into run from public.adventure_runs a where a.user_id = uid and a.claimed_at is null;
  return jsonb_build_object(
    'serverNowUtc', private.utc_instant_text(server_now),
    'balances', private.balances_json(uid),
    'streak', private.current_streak(uid),
    'activeRun', case when run.adventure_run_id is null then null else private.run_json(run) end,
    'activeRunState', case
      when run.adventure_run_id is null then null
      when server_now >= run.returns_at then 'ready'
      else 'in_progress' end,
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

create function public.get_home_state() returns jsonb
  language sql stable security invoker set search_path = '' as $$ select private.get_home_state() $$;

revoke all on function private.settle(text, jsonb) from public, anon;
grant execute on function private.settle(text, jsonb) to authenticated;
revoke all on function private.get_home_state() from public, anon;
grant execute on function private.get_home_state() to authenticated;
revoke all on function public.get_home_state() from public, anon;
grant execute on function public.get_home_state() to authenticated;
