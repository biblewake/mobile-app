-- Persist the selected Math wake-up challenge difficulty (1-6).
alter table public.alarms
  add column if not exists math_difficulty smallint not null default 2;

alter table public.alarms
  drop constraint if exists alarms_math_difficulty_valid;

alter table public.alarms
  add constraint alarms_math_difficulty_valid
  check (math_difficulty between 1 and 6);
