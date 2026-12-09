-- ──────────────────────────────────────────────────────────
-- 012 Content schema (BW-G2-01)
--
-- Implements the IDs contract 1.0.1 domains and the content schema contract 1.0.1 tables:
--   bible_editions, bible_verses        Scripture, one row per verse per edition (D-008)
--   content_pathways, content_units,
--   content_passages                    stable content identities for foreign keys
--   content_unit_versions               the immutable ContentBundle per unit version
--
-- Additive only: the legacy verse columns on alarms / wake_history / verse_stats stay until
-- the screens that use them are replaced.
--
-- Clients (anon and authenticated) can only read. Seeding and publishing use the service
-- role. Draft bundles are readable only while the `content_preview` feature flag is on
-- (content schema open question 4: on during G2–G3, off before release).
-- ──────────────────────────────────────────────────────────

-- ── Shared ID domains (IDs contract) ─────────────────────
create domain public.content_slug as text
  check (value ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(value) <= 64);

create domain public.unit_slug as text
  check (value ~ '^unit-[0-9]{2}$');

create domain public.passage_slug as text
  check (value ~ '^([1-3][a-z]{2}|[a-z]{3})-[0-9]{1,3}-[0-9]{1,3}(-[0-9]{1,3}(-[0-9]{1,3})?)?$');

create domain public.bible_edition_id as text
  check (value ~ '^[a-z0-9]{3,32}$');

create domain public.locale_id as text
  check (value ~ '^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$');

create domain public.usfm_book as text
  check (value ~ '^[1-3A-Z][A-Z]{2}$');

-- ── Bible editions and verse text ────────────────────────
create table public.bible_editions (
  id             public.bible_edition_id primary key,
  locale         public.locale_id not null,
  name_key       text not null,
  text_direction text not null default 'ltr' check (text_direction in ('ltr', 'rtl')),
  source_url     text not null,
  retrieved_on   date not null,
  license        text not null check (license in ('public_domain'))
);

-- Verse text exactly as in the edition's source files (seeded by supabase/seed, never typed).
create table public.bible_verses (
  edition_id public.bible_edition_id not null references public.bible_editions(id),
  book       public.usfm_book not null,
  chapter    smallint not null check (chapter > 0),
  verse      smallint not null check (verse > 0),
  text       text not null check (text = btrim(text) and text <> ''),
  primary key (edition_id, book, chapter, verse)
);

-- ── Content identities ───────────────────────────────────
create table public.content_pathways (
  slug          public.content_slug primary key,
  position      smallint not null unique,
  title         jsonb not null check (title ? 'en'),
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed', 'published'))
);

create table public.content_units (
  pathway_slug public.content_slug not null references public.content_pathways(slug),
  slug         public.unit_slug not null,
  position     smallint not null,
  primary key (pathway_slug, slug),
  unique (pathway_slug, position)
);

-- The stable identity of a passage-in-a-unit, for progress and settlement foreign keys.
create table public.content_passages (
  passage_path text primary key,  -- '<pathway>/<unit>/<passage>'
  pathway_slug public.content_slug not null,
  unit_slug    public.unit_slug not null,
  slug         public.passage_slug not null,
  book         public.usfm_book not null,
  chapter      smallint not null check (chapter > 0),
  verse        smallint not null check (verse > 0),
  end_chapter  smallint check (end_chapter > 0),
  end_verse    smallint check (end_verse > 0),
  foreign key (pathway_slug, unit_slug) references public.content_units(pathway_slug, slug),
  unique (pathway_slug, unit_slug, slug),
  check (passage_path = pathway_slug || '/' || unit_slug || '/' || slug),
  check (end_chapter is null or end_verse is not null)
);

-- One row per unit version. The bundle is the ContentBundle JSON, including verse text copied
-- from bible_verses; publishing checks the copy is exact.
create table public.content_unit_versions (
  pathway_slug  public.content_slug not null,
  unit_slug     public.unit_slug not null,
  version       integer not null check (version >= 1),
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed', 'published')),
  bundle        jsonb not null,
  bundle_sha256 text not null check (bundle_sha256 ~ '^[0-9a-f]{64}$'),
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz,
  published_at  timestamptz,
  primary key (pathway_slug, unit_slug, version),
  foreign key (pathway_slug, unit_slug) references public.content_units(pathway_slug, slug),
  check (review_status <> 'published' or published_at is not null),
  check ((bundle #>> '{unit,contentVersion}')::integer = version),
  check (bundle #>> '{unit,path}' = pathway_slug || '/' || unit_slug)
);

-- ── Guards ───────────────────────────────────────────────
-- True when every verse a bundle carries equals the seeded verse text.
create function private.content_bundle_verses_match(bundle jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1
    from jsonb_array_elements(bundle -> 'verses') as v
    left join public.bible_verses as b
      on b.edition_id = v ->> 'edition'
     and b.book = v ->> 'book'
     and b.chapter = (v ->> 'chapter')::smallint
     and b.verse = (v ->> 'verse')::smallint
    where b.text is distinct from v ->> 'text'
  );
$$;

-- Published versions are immutable; publishing requires an exact verse copy and a matching hash.
create function private.content_unit_versions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.review_status = 'published' then
    raise exception 'published content versions are immutable; create a new version';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.bundle_sha256 <> encode(sha256(convert_to(new.bundle::text, 'UTF8')), 'hex') then
    raise exception 'bundle_sha256 does not match the bundle';
  end if;
  if new.review_status = 'published' and not private.content_bundle_verses_match(new.bundle) then
    raise exception 'bundle verse text differs from bible_verses; re-copy it before publishing';
  end if;
  return new;
end;
$$;

revoke all on function private.content_bundle_verses_match(jsonb) from public, anon, authenticated;
revoke all on function private.content_unit_versions_guard() from public, anon, authenticated;

create trigger content_unit_versions_guard
  before insert or update or delete on public.content_unit_versions
  for each row execute function private.content_unit_versions_guard();

-- ── Row level security: read-only for clients ────────────
alter table public.bible_editions        enable row level security;
alter table public.bible_verses          enable row level security;
alter table public.content_pathways      enable row level security;
alter table public.content_units         enable row level security;
alter table public.content_passages      enable row level security;
alter table public.content_unit_versions enable row level security;

create policy "Anyone can read editions"  on public.bible_editions   for select to anon, authenticated using (true);
create policy "Anyone can read verses"    on public.bible_verses     for select to anon, authenticated using (true);
create policy "Anyone can read pathways"  on public.content_pathways for select to anon, authenticated using (true);
create policy "Anyone can read units"     on public.content_units    for select to anon, authenticated using (true);
create policy "Anyone can read passages"  on public.content_passages for select to anon, authenticated using (true);
create policy "Published versions, or drafts when content preview is on"
  on public.content_unit_versions for select to anon, authenticated
  using (
    review_status = 'published'
    or exists (select 1 from public.feature_flags f where f.key = 'content_preview' and f.value)
  );

revoke all on public.bible_editions, public.bible_verses, public.content_pathways,
  public.content_units, public.content_passages, public.content_unit_versions
  from anon, authenticated;
grant select on public.bible_editions, public.bible_verses, public.content_pathways,
  public.content_units, public.content_passages, public.content_unit_versions
  to anon, authenticated;

-- ── Users: the Bible edition preference (IDs contract) ───
-- users.preferred_translation (default 'NIV') stays for the legacy screens.
alter table public.users
  add column bible_edition_id public.bible_edition_id not null default 'engwebp';

-- ── Content preview flag (content schema open question 4) ─
insert into public.feature_flags (key, value, description)
values (
  'content_preview',
  true,
  'Builds can read draft content versions. On during G2–G3; turn off before release.'
)
on conflict (key) do nothing;
