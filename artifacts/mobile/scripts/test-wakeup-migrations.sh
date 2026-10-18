#!/usr/bin/env bash
# Run against an isolated, socket-only temporary PostgreSQL cluster, never the
# app's Supabase or Replit databases. No connection secrets are used.
set -euo pipefail
for command in initdb pg_ctl psql; do
  command -v "$command" >/dev/null || { echo "This test requires PostgreSQL tools: $command"; exit 1; }
done
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TEMP="$(mktemp -d /tmp/biblewake-migration-test.XXXXXX)"
cleanup() {
  pg_ctl -D "$TEMP/db" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf "$TEMP"
}
trap cleanup EXIT
initdb -D "$TEMP/db" -U wakeup_test -A trust --no-locale >/dev/null
pg_ctl -D "$TEMP/db" -l "$TEMP/postgres.log" -o "-k $TEMP -h '' -p 6543" -w start >/dev/null
cd "$ROOT"
psql -X -h "$TEMP" -p 6543 -U wakeup_test -d postgres -v ON_ERROR_STOP=1 <<'SQL'
create table public.alarms (
  id text primary key,
  alarm_type text not null,
  wake_up_check boolean not null default false
);
create table public.wake_history (id int generated always as identity primary key);
insert into public.alarms values
  ('legacy-verse', 'verse', true),
  ('legacy-normal', 'normal', true),
  ('no-followup', 'verse', false);

\i artifacts/mobile/supabase/migrations/005_alarm_wake_up_check_types.sql
\i artifacts/mobile/supabase/migrations/006_math_wakeup_difficulty.sql

-- Only legacy flags have been backfilled so far. These extra configurations
-- represent previously selected immediate missions that cannot be backfills.
insert into public.alarms (id, alarm_type, wake_up_check, wake_up_check_types)
values ('explicit-math', 'verse', true, array['math','typing']),
       ('explicit-typing', 'verse', false, array['typing']);
\i artifacts/mobile/supabase/migrations/007_wake_up_check_history.sql

do $$
begin
  if (select wake_up_check from public.alarms where id = 'legacy-verse') is distinct from true
    then raise exception 'Legacy verse follow-up was disabled'; end if;
  if (select wake_up_check from public.alarms where id = 'legacy-normal') is distinct from true
    then raise exception 'Normal follow-up changed'; end if;
  if (select wake_up_check from public.alarms where id = 'no-followup') is distinct from false
    then raise exception 'A follow-up was created'; end if;
  if (select wake_up_checks_configured from public.alarms where id = 'legacy-verse')
    then raise exception 'Legacy backfill was mislabeled as an explicit selection'; end if;
  if (select wake_up_check_types from public.alarms where id = 'legacy-verse') <> array['typing']
    then raise exception 'Existing row data was removed'; end if;
  if not (select wake_up_checks_configured from public.alarms where id = 'explicit-math')
    then raise exception 'Explicit math selection was lost'; end if;
  if not (select wake_up_checks_configured from public.alarms where id = 'explicit-typing')
    then raise exception 'Explicit immediate typing was lost'; end if;
  if not (select wake_up_check from public.alarms where id = 'explicit-math')
    then raise exception 'A coexisting legacy follow-up was removed'; end if;
end $$;

-- An editor save can explicitly select immediate Typing without touching the
-- original ten-minute follow-up. Reapplying the migration must preserve both.
update public.alarms set wake_up_checks_configured = true,
  wake_up_check_types = array['typing'] where id = 'legacy-verse';
\i artifacts/mobile/supabase/migrations/007_wake_up_check_history.sql

do $$
begin
  if not (select wake_up_check and wake_up_checks_configured
          from public.alarms where id = 'legacy-verse')
    then raise exception 'Reapplying migration changed existing follow-up or selection'; end if;
end $$;
insert into public.wake_history (wake_up_check_types, completed_wake_up_checks)
values (array['devotional','math','typing'], array['devotional','math','typing']);
do $$
begin
  if (select completed_wake_up_checks from public.wake_history limit 1)
      <> array['devotional','math','typing']
    then raise exception 'Mission order was not retained in history'; end if;
  begin
    insert into public.wake_history (wake_up_check_types) values (array['object-hunt']);
    raise exception 'Unknown mission was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.wake_history (wake_up_check_types, completed_wake_up_checks)
    values (array['typing'], array['math']);
    raise exception 'Unselected mission was accepted as completed';
  exception when check_violation then null;
  end;
end $$;
-- Retiring the feature must clear only legacy-derived checks, never an
-- explicitly selected immediate Typing mission or an ordered combination.
insert into public.alarms (id, alarm_type, wake_up_check, wake_up_check_types, wake_up_checks_configured)
values ('retired-only', 'verse', true, array['typing'], false);
\i artifacts/mobile/supabase/migrations/008_remove_legacy_follow_up.sql
\i artifacts/mobile/supabase/migrations/008_remove_legacy_follow_up.sql
do $$
begin
  if exists (select 1 from public.alarms where wake_up_check is true)
    then raise exception 'Retired follow-up still enabled'; end if;
  if (select wake_up_check_types from public.alarms where id = 'retired-only') <> '{}'::text[]
    then raise exception 'Legacy-only data became an immediate check'; end if;
  if (select wake_up_check_types from public.alarms where id = 'legacy-verse') <> array['typing']
    then raise exception 'Explicit immediate Typing was removed'; end if;
  if (select wake_up_check_types from public.alarms where id = 'explicit-math') <> array['math','typing']
    then raise exception 'Immediate checks or their order changed'; end if;
  if (select count(*) from public.wake_history) <> 1
    then raise exception 'Historical wake events changed'; end if;
end $$;
SQL
echo "Wake-up-check migration regression checks passed."
