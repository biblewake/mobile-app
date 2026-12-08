-- ──────────────────────────────────────────────────────────
-- Function security (database advisor fixes)
--
--   0011 function_search_path_mutable
--     handle_updated_at() gets a fixed, empty search_path.
--
--   0028 / 0029 SECURITY DEFINER functions callable through the API
--     The SECURITY DEFINER functions from 002 (delete_user) and 004
--     (start_or_get_free_access_trial) move unchanged to a `private`
--     schema that the Data API does not expose. Their bodies already
--     use schema-qualified names, so their search_path becomes empty.
--     New SECURITY INVOKER wrappers with the same names, arguments and
--     results take their place in `public`, so the app's
--       supabase.rpc('delete_user')
--       supabase.rpc('start_or_get_free_access_trial', { expected_user_id })
--     calls are unchanged. Only signed-in users (including anonymous
--     sign-ins, which use the `authenticated` role) can call them;
--     anon cannot.
--
--     rls_auto_enable() is the platform's event-trigger function behind
--     the `ensure_rls` event trigger. It is never meant to be called
--     through the API, so the API roles lose EXECUTE. Event triggers do
--     not check EXECUTE when they fire.
-- ──────────────────────────────────────────────────────────

-- handle_updated_at(): only calls now(), which lives in pg_catalog.
alter function public.handle_updated_at() set search_path = '';

-- Private schema for privileged function bodies. Not in the API's
-- exposed schemas, so nothing here is reachable through /rest/v1/rpc.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ── delete_user ───────────────────────────────────────────
alter function public.delete_user() set schema private;
alter function private.delete_user() set search_path = '';

revoke all on function private.delete_user() from public, anon;
grant execute on function private.delete_user() to authenticated;

create function public.delete_user()
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.delete_user();
$$;

revoke all on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;

-- ── start_or_get_free_access_trial ────────────────────────
alter function public.start_or_get_free_access_trial(uuid) set schema private;
alter function private.start_or_get_free_access_trial(uuid) set search_path = '';

revoke all on function private.start_or_get_free_access_trial(uuid) from public, anon;
grant execute on function private.start_or_get_free_access_trial(uuid) to authenticated;

create function public.start_or_get_free_access_trial(expected_user_id uuid)
returns table (started_at timestamptz, ends_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select trial.started_at, trial.ends_at
  from private.start_or_get_free_access_trial(expected_user_id) as trial;
$$;

revoke all on function public.start_or_get_free_access_trial(uuid) from public, anon;
grant execute on function public.start_or_get_free_access_trial(uuid) to authenticated;

-- ── rls_auto_enable (platform event-trigger function) ─────
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
