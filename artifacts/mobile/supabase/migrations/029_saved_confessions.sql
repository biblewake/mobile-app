-- ──────────────────────────────────────────────────────────
-- 029 Saved confessions (Confess V3, E01 to E05)
--
-- A private bookmark list: which confessions a user keeps. It is not a reward and nothing
-- reads it to settle one, so the client writes it directly:
--   - select, insert and delete on the user's own rows; no update (there is nothing to change)
--   - insert covers only user_id and passage_path, so saved_at is always the server's clock
--   - the foreign key and primary key limit a user to one row per existing passage
--
-- Keyed by passage path, like settlements: a confession belongs to its passage. No text is
-- stored. Rows go with the account (cascade from auth.users).
-- ──────────────────────────────────────────────────────────

create table public.saved_confessions (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  passage_path text not null references public.content_passages(passage_path),
  saved_at     timestamptz not null default now(),
  primary key (user_id, passage_path)
);

create index saved_confessions_passage_path_idx on public.saved_confessions (passage_path);

alter table public.saved_confessions enable row level security;

create policy "Read own saved confessions" on public.saved_confessions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Save own confessions" on public.saved_confessions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Remove own saved confessions" on public.saved_confessions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.saved_confessions from public, anon, authenticated;
grant select, delete on public.saved_confessions to authenticated;
grant insert (user_id, passage_path) on public.saved_confessions to authenticated;
