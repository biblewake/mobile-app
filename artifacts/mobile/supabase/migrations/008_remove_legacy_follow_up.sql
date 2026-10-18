-- Apply after 007_wake_up_check_history.sql.
-- Retire only the ten-minute follow-up. Keep explicitly selected immediate
-- missions, their order, all main alarm schedules, and historical wake events.
begin;

-- These values were copied from the legacy flag by migration 005, not
-- deliberately selected immediate missions. Do not turn retired follow-ups
-- into new Typing requirements.
update public.alarms
set wake_up_check_types = '{}'
where wake_up_checks_configured is not true
  and wake_up_check is true
  and wake_up_check_types = array['typing']::text[];

update public.alarms
set wake_up_check = false,
    wake_up_checks_configured = true;

alter table public.alarms alter column wake_up_check set default false;
comment on column public.alarms.wake_up_check is
  'Retired ten-minute follow-up; retained only for older-client compatibility. New clients always write false.';

commit;
