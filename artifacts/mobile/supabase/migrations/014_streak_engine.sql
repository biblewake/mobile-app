-- ──────────────────────────────────────────────────────────
-- 014 Streak engine (BW-G2-01)
--
-- A line-by-line SQL port of computeStreak() and its helpers from the streak rules contract
-- 1.0.1 (artifacts/mobile/lib/contracts/streak-rules.ts). Pure functions only: no tables, no
-- Supabase objects. That keeps this file loadable into a plain Postgres, where CI runs the
-- parity test (supabase/tests/streak-parity.mjs) against the TypeScript reference.
--
--   private.local_date_of(instant, tz)            the local calendar date of an instant
--   private.start_of_local_day(date, tz)          the first instant of a local date (DST-safe)
--   private.missed_days_between(d1, tz1, d2, tz2) whole local days in tz2 between the two days
--   private.compute_streak(days, as_of, tz, grace) StreakState as jsonb
--   private.is_valid_time_zone(tz)                 used by settlement's time-zone fallback
--
-- The settlement functions (migration 015) are the only callers; nothing here is exposed
-- through the API.
-- ──────────────────────────────────────────────────────────

create schema if not exists private;

-- An IANA zone name Postgres knows. Abbreviations ('EST') and POSIX offsets ('UTC+5') are
-- refused: devices send region names, and the reference implementation uses Intl's zones.
create function private.is_valid_time_zone(tz text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if tz is null or (tz !~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$' and tz <> 'UTC') then
    return false;
  end if;
  if tz ~ '^(UTC|GMT)[+-]' or tz ~ '^[A-Z]{3,5}$' and tz not in ('UTC', 'GMT') then
    return false;
  end if;
  perform now() at time zone tz;
  return true;
exception when others then
  return false;
end;
$$;

create function private.local_date_of(instant timestamptz, tz text)
returns date
language sql
immutable
strict
set search_path = ''
as $$
  select (instant at time zone tz)::date;
$$;

-- First instant whose local date (in tz) is d. When local midnight doesn't exist or happens
-- twice, the steps below land on the same instant the reference finds (15-minute steps).
create function private.start_of_local_day(d date, tz text)
returns timestamptz
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  guess timestamptz := (d::timestamp) at time zone tz;
begin
  while private.local_date_of(guess, tz) < d loop
    guess := guess + interval '15 minutes';
  end loop;
  while private.local_date_of(guess - interval '1 millisecond', tz) = d loop
    guess := guess - interval '15 minutes';
  end loop;
  return guess;
end;
$$;

-- Full local calendar days, in next_tz, that lie entirely after the end of prev_date (in
-- prev_tz) and before next_date. 0 means next continues the streak.
create function private.missed_days_between(prev_date date, prev_tz text, next_date date, next_tz text)
returns integer
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  end_of_prev timestamptz := private.start_of_local_day(prev_date + 1, prev_tz);
  missed integer := 0;
  day date := next_date - 1;
begin
  while missed < 400 and private.start_of_local_day(day, next_tz) >= end_of_prev loop
    missed := missed + 1;
    day := day - 1;
  end loop;
  return missed;
end;
$$;

-- computeStreak(days, asOf, grace). days: jsonb array of {localDate, timeZone}; grace:
-- {mode: "none" | "monthly_allowance", perMonth}. Returns the StreakState object.
create function private.compute_streak(
  days jsonb,
  as_of timestamptz,
  as_of_tz text,
  grace jsonb default '{"mode": "monthly_allowance", "perMonth": 1}'::jsonb
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  as_of_local date := private.local_date_of(as_of, as_of_tz);
  per_month integer := case when grace ->> 'mode' = 'monthly_allowance' then (grace ->> 'perMonth')::integer else 0 end;
  grace_used jsonb := '{}'::jsonb;  -- {"YYYY-MM": n}
  current_run integer := 0;
  longest integer := 0;
  total integer := 0;
  prev_date date;
  prev_tz text;
  missed integer;
  missed_day date;
  month_key text;
  status text;
  grace_available integer;
  r record;
begin
  -- One row per local date (the first attribution wins), ordered by when that day began.
  for r in
    select u.local_date, u.time_zone
    from (
      select distinct on ((e.value ->> 'localDate')::date)
             (e.value ->> 'localDate')::date as local_date,
             e.value ->> 'timeZone' as time_zone,
             e.ordinality as ord
      from jsonb_array_elements(coalesce(days, '[]'::jsonb)) with ordinality as e
      order by (e.value ->> 'localDate')::date, e.ordinality
    ) as u
    order by private.start_of_local_day(u.local_date, u.time_zone), u.ord
  loop
    total := total + 1;
    if prev_date is null then
      current_run := 1;
    else
      missed := private.missed_days_between(prev_date, prev_tz, r.local_date, r.time_zone);
      missed_day := r.local_date - 1;
      month_key := to_char(missed_day, 'YYYY-MM');
      if missed = 0 then
        current_run := current_run + 1;
      elsif missed = 1 and coalesce((grace_used ->> month_key)::integer, 0) < per_month then
        grace_used := grace_used || jsonb_build_object(month_key, coalesce((grace_used ->> month_key)::integer, 0) + 1);
        current_run := current_run + 1;
      else
        current_run := 1;
      end if;
    end if;
    longest := greatest(longest, current_run);
    prev_date := r.local_date;
    prev_tz := r.time_zone;
  end loop;

  grace_available := greatest(0, per_month - coalesce((grace_used ->> to_char(as_of_local, 'YYYY-MM'))::integer, 0));

  if prev_date is null then
    return jsonb_build_object(
      'current', 0, 'longest', 0, 'activeDaysTotal', 0, 'lastActiveLocalDate', null,
      'status', 'none', 'graceAvailable', grace_available, 'asOfLocalDate', to_char(as_of_local, 'YYYY-MM-DD'));
  end if;

  if prev_date >= as_of_local
     or private.start_of_local_day(prev_date, prev_tz) >= private.start_of_local_day(as_of_local, as_of_tz) then
    status := 'active_today';
  else
    missed := private.missed_days_between(prev_date, prev_tz, as_of_local, as_of_tz);
    month_key := to_char(as_of_local - 1, 'YYYY-MM');
    if missed = 0 then
      status := 'at_risk';
    elsif missed = 1 and coalesce((grace_used ->> month_key)::integer, 0) < per_month then
      status := 'grace_pending';
    else
      status := 'broken';
    end if;
  end if;

  return jsonb_build_object(
    'current', case when status = 'broken' then 0 else current_run end,
    'longest', longest,
    'activeDaysTotal', total,
    'lastActiveLocalDate', to_char(prev_date, 'YYYY-MM-DD'),
    'status', status,
    'graceAvailable', grace_available,
    'asOfLocalDate', to_char(as_of_local, 'YYYY-MM-DD'));
end;
$$;

revoke all on function private.is_valid_time_zone(text) from public;
revoke all on function private.local_date_of(timestamptz, text) from public;
revoke all on function private.start_of_local_day(date, text) from public;
revoke all on function private.missed_days_between(date, text, date, text) from public;
revoke all on function private.compute_streak(jsonb, timestamptz, text, jsonb) from public;
