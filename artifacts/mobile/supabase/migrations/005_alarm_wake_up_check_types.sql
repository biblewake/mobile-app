-- Store the optional wake-up checks selected for each alarm.
-- The legacy boolean remains synchronized with the Typing challenge because
-- the current alarm runner only implements that wake-up challenge.
alter table public.alarms
  add column if not exists wake_up_check_types text[] not null default '{}';

-- Preserve existing Typing checks for alarms created before this column existed.
update public.alarms
set wake_up_check_types = array['typing']::text[]
where wake_up_check = true
  and cardinality(wake_up_check_types) = 0;

alter table public.alarms
  drop constraint if exists alarms_wake_up_check_types_valid;

alter table public.alarms
  add constraint alarms_wake_up_check_types_valid
  check (
    wake_up_check_types <@ array['typing', 'math', 'devotional']::text[]
  );
