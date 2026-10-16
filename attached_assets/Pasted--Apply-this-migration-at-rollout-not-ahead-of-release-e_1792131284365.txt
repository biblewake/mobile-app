-- Apply this migration at rollout, not ahead of release: existing accounts'
-- seven-day windows begin when it runs. Database dates are immutable to clients.
create table if not exists public.user_free_access_trials (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  started_at timestamptz not null,
  ends_at    timestamptz not null,
  constraint user_free_access_trials_valid_window
    check (ends_at > started_at)
);

alter table public.user_free_access_trials enable row level security;

create policy "Users can view own free-access trial"
  on public.user_free_access_trials for select
  to authenticated
  using (auth.uid() = user_id);

revoke all on public.user_free_access_trials from anon, authenticated;
grant select on public.user_free_access_trials to authenticated;

-- Accounts that existed at rollout receive seven days beginning when this
-- migration runs. New accounts are initialized by the RPC below.
insert into public.user_free_access_trials (user_id, started_at, ends_at)
select id, transaction_timestamp(), transaction_timestamp() + interval '7 days'
from auth.users
on conflict (user_id) do nothing;

create or replace function public.start_or_get_free_access_trial(expected_user_id uuid)
returns table (started_at timestamptz, ends_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  requesting_user_id uuid := auth.uid();
begin
  if requesting_user_id is null then
    raise exception 'Authentication is required to start free access';
  end if;
  if expected_user_id is distinct from requesting_user_id then
    raise exception 'The active account changed during the access request';
  end if;

  insert into public.user_free_access_trials (user_id, started_at, ends_at)
  values (
    requesting_user_id,
    transaction_timestamp(),
    transaction_timestamp() + interval '7 days'
  )
  on conflict (user_id) do nothing;

  return query
    select trial.started_at, trial.ends_at
    from public.user_free_access_trials as trial
    where trial.user_id = requesting_user_id;
end;
$$;

revoke all on function public.start_or_get_free_access_trial(uuid) from public, anon;
grant execute on function public.start_or_get_free_access_trial(uuid) to authenticated;
