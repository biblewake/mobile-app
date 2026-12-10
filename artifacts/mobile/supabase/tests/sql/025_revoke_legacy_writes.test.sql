-- SQL tests for migration 025 (QA-04, QA-09): the legacy reward tables are
-- read-only to clients, and the transcript column is gone.
--
-- One transaction: BEGIN … ROLLBACK, so nothing commits (no test user, no row).
-- The last SELECT before the ROLLBACK returns {"all_checks_passed": true, ...}.

begin;

create temp table _c (label text primary key, ok boolean not null);

-- Grants: no client can insert, update or delete; authenticated can still read.
insert into _c
select format('%s: no %s for %s', t, p, r),
  not has_table_privilege(r, format('public.%I', t), p)
from unnest(array['wake_history', 'streaks', 'verse_stats']) as t,
     unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p,
     unnest(array['anon', 'authenticated']) as r;

insert into _c
select format('%s: authenticated can read', t), has_table_privilege('authenticated', format('public.%I', t), 'SELECT')
from unnest(array['wake_history', 'streaks', 'verse_stats']) as t;

insert into _c
select format('%s: anon cannot read', t), not has_table_privilege('anon', format('public.%I', t), 'SELECT')
from unnest(array['wake_history', 'streaks', 'verse_stats']) as t;

-- Policies: only a select policy on each table, scoped to the user's own rows.
insert into _c
select format('%s: select-only policies', t),
  coalesce(bool_and(cmd = 'SELECT'), false) and count(*) >= 1
from unnest(array['wake_history', 'streaks', 'verse_stats']) as t
left join pg_policies p on p.schemaname = 'public' and p.tablename = t
group by t;

insert into _c
select format('%s: read policy is own rows', t),
  exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = t and p.cmd = 'SELECT'
      and p.qual like '%auth.uid()%' and p.qual like '%user_id%'
  )
from unnest(array['wake_history', 'streaks', 'verse_stats']) as t;

-- RLS still on.
insert into _c
select format('%s: RLS enabled', c.relname), c.relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('wake_history', 'streaks', 'verse_stats');

-- QA-09: the transcript column is gone.
insert into _c values ('wake_history.recital_transcript dropped', not exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'wake_history' and column_name = 'recital_transcript'
));

-- Account deletion still clears the rows: the work runs as its owner. Since 010 the definer is
-- private.delete_user(); public.delete_user() is the invoker wrapper the client calls.
insert into _c
select 'private.delete_user is security definer', coalesce((
  select p.prosecdef
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'delete_user'), false);
insert into _c values ('public.delete_user wrapper exists', exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'delete_user'));

-- A signed-in client's write is refused (as the authenticated role, no row needed).
do $$
declare refused boolean := false;
begin
  set local role authenticated;
  begin
    insert into public.streaks (user_id, current_streak, longest_streak) values (gen_random_uuid(), 99, 99);
  exception when others then
    -- 42501 insufficient_privilege is the only right answer; any other error
    -- (a foreign key, say) means the write got past the grant.
    refused := sqlstate = '42501';
  end;
  reset role;
  insert into _c values ('authenticated insert into streaks is refused', refused);
end;
$$;

select jsonb_build_object(
  'all_checks_passed', bool_and(ok),
  'checks', jsonb_object_agg(label, ok)
) as result
from _c;

rollback;
