-- SQL tests for migration 024 (the analytics outbox schedule).
--
-- One transaction: BEGIN … ROLLBACK, so nothing commits. It never reads or prints the Vault
-- value: it checks only whether a secret named analytics_sender_token exists, and runs the job
-- body only when none does (the no-op case), so no request is made.
-- The last SELECT before the ROLLBACK returns {"all_checks_passed": true, ...}.

begin;

create temp table _c (label text primary key, ok boolean not null);

-- The job: every minute, calling the function, active.
insert into _c
select 'job scheduled every minute', count(*) = 1
from cron.job
where jobname = 'analytics-outbox-sender'
  and schedule = '* * * * *'
  and command = 'select private.send_analytics_outbox()'
  and active;

-- The function: SECURITY DEFINER, empty search_path, not executable by clients.
insert into _c
select 'definer with empty search_path',
  p.prosecdef and p.proconfig @> array['search_path=""']
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private' and p.proname = 'send_analytics_outbox';

insert into _c values
  ('anon cannot execute', not has_function_privilege('anon', 'private.send_analytics_outbox()', 'execute')),
  ('authenticated cannot execute', not has_function_privilege('authenticated', 'private.send_analytics_outbox()', 'execute')),
  ('public schema exposes nothing', not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'send_analytics_outbox'));

-- The secret's presence (never its value).
create temp table _s as
select exists (select 1 from vault.secrets where name = 'analytics_sender_token') as token_set;

-- No-op while the secret is missing: returns null and queues no request.
do $$
declare
  before_count bigint;
  after_count bigint;
  result bigint;
begin
  if (select token_set from _s) then
    insert into _c values ('no-op without the secret (skipped: secret is set)', true);
    return;
  end if;
  select count(*) into before_count from net.http_request_queue;
  result := private.send_analytics_outbox();
  select count(*) into after_count from net.http_request_queue;
  insert into _c values ('no-op without the secret', result is null and after_count = before_count);
end;
$$;

select jsonb_build_object(
  'all_checks_passed', bool_and(ok),
  'token_set', (select token_set from _s),
  'checks', jsonb_object_agg(label, ok)
) as result
from _c;

rollback;
