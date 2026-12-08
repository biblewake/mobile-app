-- ──────────────────────────────────────────────────────────
-- public.feature_flags
--     Remote boolean switches read by hooks/useFeatureFlag.ts:
--       supabase.from('feature_flags').select('value').eq('key', k).single()
--     The app runs this query before sign-in, so anon must be able to
--     read. A missing row or a read error makes the app treat the flag
--     as false (lib/featureFlags.ts).
--
--     Clients may only read. Flags are changed from the dashboard or a
--     service-role connection.
-- ──────────────────────────────────────────────────────────
create table if not exists public.feature_flags (
  key         text primary key,
  value       boolean not null default false,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.feature_flags enable row level security;

create policy "Anyone can read feature flags"
  on public.feature_flags for select
  to anon, authenticated
  using (true);

revoke all on public.feature_flags from anon, authenticated;
grant select on public.feature_flags to anon, authenticated;

create trigger feature_flags_updated_at
  before update on public.feature_flags
  for each row execute function public.handle_updated_at();

-- Flags the current app reads. On means guest (anonymous) sign-in is
-- offered on the onboarding account screen; it needs Anonymous Sign-Ins
-- enabled under Authentication → Sign In / Providers.
insert into public.feature_flags (key, value, description)
values (
  'show_guest_login',
  true,
  'Show the "continue as guest" (anonymous sign-in) option on the onboarding account screen.'
)
on conflict (key) do nothing;
