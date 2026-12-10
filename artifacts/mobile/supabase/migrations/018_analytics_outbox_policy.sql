-- ──────────────────────────────────────────────────────────
-- 018 Analytics outbox: an explicit deny policy (BW-G2-01)
--
-- The outbox is server-only (017: RLS on, every client privilege revoked). With no policy the
-- security advisor reports rls_enabled_no_policy (INFO). This policy states the intent instead:
-- clients match no row, whatever grants a later change might add. Settlement writes as the
-- table owner and A7's sender uses the service role; neither is subject to it.
-- ──────────────────────────────────────────────────────────

create policy "Server only: clients never read or write the outbox"
  on public.analytics_outbox
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);
