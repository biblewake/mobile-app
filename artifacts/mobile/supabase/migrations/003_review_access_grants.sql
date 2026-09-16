-- ──────────────────────────────────────────────────────────
-- Google Play review access
--     Account-scoped, default-off entitlement used only to let
--     a designated Android reviewer bypass the subscription paywall.
--
--     Authenticated clients may read only their own grant. They cannot
--     create, enable, update, or delete grants; those operations must be
--     performed by a trusted administrator/service-role connection.
-- ──────────────────────────────────────────────────────────
create table if not exists public.review_access_grants (
  user_id    uuid primary key references public.users(id) on delete cascade,
  enabled    boolean not null default false,
  platform   text not null default 'android' check (platform = 'android'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.review_access_grants enable row level security;

create policy "Users can view own review access grant"
  on public.review_access_grants for select
  to authenticated
  using (auth.uid() = user_id);

revoke insert, update, delete on public.review_access_grants from anon, authenticated;
grant select on public.review_access_grants to authenticated;

create trigger review_access_grants_updated_at
  before update on public.review_access_grants
  for each row execute function public.handle_updated_at();