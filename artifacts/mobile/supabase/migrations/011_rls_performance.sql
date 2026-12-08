-- ──────────────────────────────────────────────────────────
-- RLS and index performance (database advisor fixes)
--
--   0003 auth_rls_initplan
--     auth.uid() is wrapped in (select auth.uid()) so Postgres evaluates
--     it once per query instead of once per row. Policies are also
--     limited to the `authenticated` role (anonymous sign-ins use it
--     too); for the anon role auth.uid() is null, so these policies
--     never matched anon rows anyway.
--
--   0001 unindexed_foreign_keys
--     Covering indexes for the foreign keys on alarms and wake_history.
-- ──────────────────────────────────────────────────────────

-- ── public.users ──────────────────────────────────────────
alter policy "Users can view own row"
  on public.users
  to authenticated
  using ((select auth.uid()) = id);

alter policy "Users can update own row"
  on public.users
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

alter policy "Users can insert own row"
  on public.users
  to authenticated
  with check ((select auth.uid()) = id);

-- ── owner-only tables ─────────────────────────────────────
alter policy "Users can manage own alarms"
  on public.alarms
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users can manage own wake history"
  on public.wake_history
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users can manage own streak"
  on public.streaks
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users can manage own verse stats"
  on public.verse_stats
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users can manage own onboarding answers"
  on public.onboarding_answers
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── read-only grants ──────────────────────────────────────
alter policy "Users can view own review access grant"
  on public.review_access_grants
  to authenticated
  using ((select auth.uid()) = user_id);

alter policy "Users can view own free-access trial"
  on public.user_free_access_trials
  to authenticated
  using ((select auth.uid()) = user_id);

-- ── foreign-key indexes ───────────────────────────────────
-- alarms and wake_history are read per user, newest first.
create index if not exists alarms_user_id_idx
  on public.alarms (user_id);
create index if not exists alarms_verse_background_image_id_idx
  on public.alarms (verse_background_image_id);

create index if not exists wake_history_user_id_dismissed_at_idx
  on public.wake_history (user_id, dismissed_at desc);
create index if not exists wake_history_alarm_id_idx
  on public.wake_history (alarm_id);
create index if not exists wake_history_verse_background_image_id_idx
  on public.wake_history (verse_background_image_id);
