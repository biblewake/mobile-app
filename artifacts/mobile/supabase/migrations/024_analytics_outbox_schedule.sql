-- ──────────────────────────────────────────────────────────
-- 024 Analytics outbox: the sender's schedule (BW-G2-09)
--
-- Every minute pg_cron calls private.send_analytics_outbox(), which POSTs to the
-- analytics-outbox-sender Edge Function through pg_net. The function reads undelivered
-- outbox rows (017) and imports them into Mixpanel (supabase/functions/analytics-outbox-sender).
--
-- Fails safe until the founder configures it:
-- - The bearer token comes from Vault (`analytics_sender_token`), never from this file. While
--   that secret is missing or empty the job is a no-op: it raises a WARNING (no value in it)
--   and makes no request. Nothing errors.
-- - With the token set but the function's own secrets missing, the function replies
--   503 not_configured and changes nothing.
-- - The token is never selected into a result, logged or stored outside pg_net's request queue.
--
-- NEW project only (D-001, D-010): the URL is jxyevrzlzyekmbqyiloq's. Re-running is safe:
-- cron.schedule replaces a job of the same name.
-- ──────────────────────────────────────────────────────────

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;

create or replace function private.send_analytics_outbox()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_token text;
begin
  select s.decrypted_secret into sender_token
  from vault.decrypted_secrets s
  where s.name = 'analytics_sender_token'
  limit 1;

  if sender_token is null or length(sender_token) = 0 then
    raise warning 'analytics outbox: the Vault secret analytics_sender_token is not set, so nothing is sent';
    return null;
  end if;

  -- The request id, so a run can be traced in net._http_response.
  return net.http_post(
    url := 'https://jxyevrzlzyekmbqyiloq.supabase.co/functions/v1/analytics-outbox-sender',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || sender_token
    ),
    timeout_milliseconds := 55000
  );
end;
$$;

comment on function private.send_analytics_outbox() is
  'BW-G2-09: pg_cron calls this every minute. No-op (WARNING) while Vault analytics_sender_token is unset.';

-- Only the scheduler (postgres) runs it. Clients can't reach the private schema's functions.
revoke all on function private.send_analytics_outbox() from public, anon, authenticated;

select cron.schedule(
  'analytics-outbox-sender',
  '* * * * *',
  'select private.send_analytics_outbox()'
);
