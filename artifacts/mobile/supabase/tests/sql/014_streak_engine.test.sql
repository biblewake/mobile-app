-- SQL checks for migration 014 (streak engine). The full parity test against computeStreak is
-- supabase/tests/streak-parity.mjs (CI runs all cases in Postgres 17; through MCP, run the SQL
-- from `--sql named` and compare the saved row with `--compare named <file>`).

do $$
begin
  -- Time-zone validation for settlement's fallback (stored zone, then UTC).
  if not (private.is_valid_time_zone('America/Chicago') and private.is_valid_time_zone('UTC')
          and private.is_valid_time_zone('Etc/GMT+5')) then
    raise exception 'FAIL: valid zones refused';
  end if;
  if private.is_valid_time_zone('Mars/Olympus') or private.is_valid_time_zone('EST')
     or private.is_valid_time_zone('UTC+5') or private.is_valid_time_zone('') or private.is_valid_time_zone(null) then
    raise exception 'FAIL: invalid zone accepted';
  end if;

  -- Local day, never UTC day: 23:30 in Los Angeles is still 8 December.
  if private.local_date_of('2026-12-09T07:30:00Z', 'America/Los_Angeles') <> '2026-12-08' then
    raise exception 'FAIL: local date';
  end if;

  -- DST: 23- and 25-hour days in Chicago.
  if private.start_of_local_day('2027-03-15', 'America/Chicago') - private.start_of_local_day('2027-03-14', 'America/Chicago') <> interval '23 hours'
     or private.start_of_local_day('2026-11-02', 'America/Chicago') - private.start_of_local_day('2026-11-01', 'America/Chicago') <> interval '25 hours' then
    raise exception 'FAIL: DST day lengths';
  end if;

  -- Date line: Monday in Los Angeles, then Wednesday in Tokyo, misses no whole day.
  if private.missed_days_between('2026-12-07', 'America/Los_Angeles', '2026-12-09', 'Asia/Tokyo') <> 0 then
    raise exception 'FAIL: east across the date line';
  end if;
end $$;
