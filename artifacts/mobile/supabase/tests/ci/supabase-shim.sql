-- The few Supabase platform objects the migrations expect, for a plain Postgres container in CI
-- (BW-G3-03). Never run this on a Supabase project: there these objects already exist.
--
-- - roles: anon, authenticated, service_role, authenticator
-- - schema auth: auth.users (the columns the tests insert) and auth.uid() / auth.role() /
--   auth.jwt(), read from request.jwt.claims the way PostgREST sets it
-- - Supabase's default privileges on schema public
-- - schema extensions: uuid-ossp and pgcrypto
-- - public.rls_auto_enable(): the platform's event-trigger function, so 010 can revoke it

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator login noinherit; end if;
end
$$;
grant anon, authenticated, service_role to authenticator;
grant usage on schema public to anon, authenticated, service_role;
-- Supabase's default privileges on public: table access is then decided by RLS and by each
-- migration's own revokes, as on the real project.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id         uuid primary key,
  aud        text,
  role       text,
  email      text,
  created_at timestamptz not null default now()
);

create or replace function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select auth.jwt() ->> 'role'
$$;

grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;

create or replace function public.rls_auto_enable() returns event_trigger
language plpgsql
as $$ begin end $$;
