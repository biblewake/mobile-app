-- Apply after 005_alarm_wake_up_check_types.sql and 006_math_wakeup_difficulty.sql.
-- Arrays preserve the user's chosen order. Existing row-level security remains
-- unchanged: accounts can only manage their own alarm/history rows.
begin;

-- 005 backfilled ['typing'] from the legacy follow-up flag. Keep that flag
-- unchanged, and distinguish backfilled values from explicit immediate checks.
alter table public.alarms
  add column if not exists wake_up_checks_configured boolean not null default false;

-- These configurations could not have come from the legacy-only backfill.
-- Ambiguous ['typing'] + follow-up rows remain legacy-only until the user
-- explicitly selects immediate checks in the alarm editor.
update public.alarms
set wake_up_checks_configured = true
where cardinality(wake_up_check_types) > 0
  and (wake_up_check is not true or wake_up_check_types <> array['typing']::text[]);

alter table public.wake_history
  add column if not exists wake_up_check_types text[] not null default '{}',
  add column if not exists completed_wake_up_checks text[] not null default '{}';

alter table public.wake_history drop constraint if exists wake_history_checks_valid;
alter table public.wake_history add constraint wake_history_checks_valid check (
  wake_up_check_types <@ array['typing', 'math', 'devotional']::text[] and
  completed_wake_up_checks <@ wake_up_check_types and
  cardinality(wake_up_check_types) <= 3 and
  cardinality(completed_wake_up_checks) <= 3 and
  array_position(wake_up_check_types, null) is null and
  array_position(completed_wake_up_checks, null) is null
);
commit;
