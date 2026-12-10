-- ──────────────────────────────────────────────────────────
-- 025 Close the legacy reward tables to client writes (QA-04, QA-09)
--
-- Settlement is the only writer of streaks and stats (streak contract
-- rule 1; reward settlement contract "One writer"). QA-03 removed the last
-- client writers (RecitalFlow → recordWakeEvent, AlarmContext and
-- AuthContext upserting `streaks`). Here the server stops allowing them:
--
--   wake_history, streaks, verse_stats
--     - the "manage own" FOR ALL policies are replaced by read-own policies
--     - INSERT, UPDATE and DELETE are revoked from anon and authenticated
--     - SELECT on the user's own rows stays, for any legacy reader
--
--   wake_history.recital_transcript  dropped (QA-09: privacy rule 7, a
--     transcript is never stored; nothing writes or reads it any more)
--
-- delete_user() is SECURITY DEFINER, so account deletion still clears these
-- rows. Applied to the NEW project only (D-010).
-- ──────────────────────────────────────────────────────────

drop policy if exists "Users can manage own wake history" on public.wake_history;
drop policy if exists "Users can manage own streak"       on public.streaks;
drop policy if exists "Users can manage own verse stats"  on public.verse_stats;

create policy "Users can read own wake history" on public.wake_history
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can read own streak" on public.streaks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can read own verse stats" on public.verse_stats
  for select to authenticated using ((select auth.uid()) = user_id);

revoke insert, update, delete, truncate on public.wake_history, public.streaks, public.verse_stats
  from anon, authenticated;
revoke all on public.wake_history, public.streaks, public.verse_stats from anon;
grant select on public.wake_history, public.streaks, public.verse_stats to authenticated;

alter table public.wake_history drop column if exists recital_transcript;
