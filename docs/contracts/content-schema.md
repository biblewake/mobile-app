# Content schema contract

| | |
|---|---|
| Version | 1.2.0 |
| Status | draft |
| Owner | A1 Backend |
| Ticket | BW-G1-01 |
| Depends on | [IDs contract](ids.md) |
| Types | [`artifacts/mobile/lib/contracts/content-schema.ts`](../../artifacts/mobile/lib/contracts/content-schema.ts) |
| Fixture | [`artifacts/mobile/fixtures/content/unit-01-gods-love.json`](../../artifacts/mobile/fixtures/content/unit-01-gods-love.json) |
| Tests | [`artifacts/mobile/lib/contracts/content-schema.test.mjs`](../../artifacts/mobile/lib/contracts/content-schema.test.mjs) |

## Purpose

One shape for learning content (pathways, units, passages), from the database to the device's
offline cache. A2 (learning engine) builds against it; A1 seeds and serves it. It keeps three
rules from the decision log:

- Scripture is WEB `engwebp` text from its source files, stored per edition, never generated or typed
  from memory (D-008).
- Everything language-specific is stored per locale or per edition, so a new language needs data,
  not schema changes (D-009).
- Content is reviewed before users see it: `draft`, then `reviewed`, then `published`.

## Definitions

- **Pathway:** a learning track (`rooted-in-the-word`). Has ordered units.
- **Unit:** a themed group of 4–7 passages (`unit-01`, "God's Love"). The unit is the unit of review,
  versioning and download.
- **Passage:** one contiguous verse range taught as one memory item (`jhn-3-16`, `lam-3-22-23`).
- **Edition:** one Bible text (`engwebp`). An edition has exactly one locale.
- **Verse text:** one verse of one edition, exactly as in the edition's source files.
- **Per-locale field (`Localized<T>`):** an object keyed by locale (`{ "en": … }`). The default locale
  `en` is always present.
- **Per-edition field (`PerEdition<T>`):** an object keyed by edition (`{ "engwebp": … }`). Used for
  anything that quotes or splits the verse text (chunks, near-misses, display notes), because
  those depend on the exact wording, not just the language.
- **Content bundle:** one unit at one content version with everything the device needs to teach it
  offline: pathway and unit metadata, editions, verse text, passages and scoring rules.

## Interface

The types are in `content-schema.ts`. A bundle looks like this (abridged from the fixture):

```jsonc
{
  "schemaVersion": "1.0.0",
  "pathway": { "slug": "rooted-in-the-word", "position": 1, "title": { "en": "Rooted in the Word" }, "reviewStatus": "draft" },
  "unit": {
    "slug": "unit-01", "path": "rooted-in-the-word/unit-01", "pathway": "rooted-in-the-word", "position": 1,
    "contentVersion": 1, "contentVersionRef": "rooted-in-the-word/unit-01@1", "reviewStatus": "draft",
    "title": { "en": "God's Love" },
    "passages": ["jhn-3-16", "1jn-4-19", "rom-5-8", "jer-31-3", "lam-3-22-23", "rom-8-38-39"]
  },
  "editions": [{ "id": "engwebp", "locale": "en", "nameKey": "bible.editions.engwebp", "textDirection": "ltr",
                 "source": { "url": "https://ebible.org/engwebp/", "retrievedOn": "2026-12-07", "format": "usfm" },
                 "license": "public_domain" }],
  "verses": [{ "edition": "engwebp", "book": "JHN", "chapter": 3, "verse": 16, "text": "…" }],
  "passages": [{
    "slug": "jhn-3-16", "path": "rooted-in-the-word/unit-01/jhn-3-16", "position": 1,
    "ref": { "book": "JHN", "chapter": 3, "verse": 16 }, "difficulty": 2,
    "chunks":       { "engwebp": ["…", "…"] },
    "explanations": { "en": [{ "term": "only born", "meaning": "…" }] },
    "context":      { "en": "…" },
    "confession":   { "kind": "paraphrase", "text": { "en": "…" } },
    "nearMisses":   { "engwebp": [{ "expected": "only born son", "accepted": ["only begotten son", "one and only son"] }] },
    "display":      { "engwebp": [] },
    "notes":        [{ "audience": "reviewer", "text": "…" }]
  }],
  "scoring": [{ "edition": "engwebp",
                "normalization": ["unify_apostrophes", "lowercase", "strip_quote_marks", "strip_punctuation", "collapse_whitespace"],
                "equivalences": [{ "forms": ["don't", "do not"] }, { "forms": ["loving kindness", "lovingkindness"] }] }]
}
```

### Field notes

| Field | Stored per | Notes |
|---|---|---|
| `pathway.title`, `unit.title` | locale | Display titles. Slugs never change when titles do |
| `verses[].text` | edition | One row per verse, copied exactly from the edition source. A passage's text is its verses joined by one space |
| `chunks` | edition | Memorization chunks. Joined and normalized, they equal the passage text (tested). May drop a source quote mark, as Jeremiah 31:3 does |
| `explanations` | locale | Word or phrase explanations. Each `term` appears in that locale's edition text (tested) |
| `context` | locale | Optional background. `null` when there is none |
| `confession` | locale | **Always** `kind: "paraphrase"`. A first-person paraphrase derived from the passage, never Bible text. The UI labels it with string key `content.confession.paraphraseLabel` |
| `confession.themes` | none | Optional, 1.1.0. Zero or more of `peace-and-trust`, `identity-in-christ`, `faith-and-courage`, `prayer-and-hope`, `gratitude`, each once. The app offers a theme once it has three confessions, and ignores names it doesn't know |
| `nearMisses` | edition | Wordings from other translations a user may know. They count as near-misses in early practice, not failures. Normalized phrases |
| `display` | edition | Where display differs from the raw source. The spoken and scored words never change |
| `notes` | none | Internal notes for reviewers and engineers. Never shown to users, so not localized |
| `scoring.normalization` | edition | Applied in order to both the expected text and the transcript before matching |
| `scoring.equivalences` | edition | Forms that score as exactly equal: contractions, compound spellings |
| `difficulty` | none | 1 (easiest) to 5. Draft values from the content doc |

### Scoring equivalences

Normalization runs first, in this order:

1. `unify_apostrophes`: curly and modifier apostrophes become `'`
2. `lowercase`: this alone makes `LORD's` equal `Lord's`, so that needs no entry
3. `strip_quote_marks`: double quotes, and single quotes at word edges; apostrophes inside words stay (`don't`)
4. `strip_punctuation`: `. , ; : ! ? ( )` and dashes
5. `collapse_whitespace`

Then equivalences apply. The test file has a reference `normalize()`; A2 owns the real scorer
and must match it on the fixture's cases. Unit 1 needs:

- `don't` = `do not` (Lamentations 3:22)
- `loving kindness` = `lovingkindness` (Jeremiah 31:3), and the plural `loving kindnesses` = `lovingkindnesses` (Lamentations 3:22)
- near-misses for John 3:16: `only begotten son` (KJV), `one and only son` (NIV) for `only born son`

### Display notes

Jeremiah 31:3's quotation continues into verse 4, so the source has an opening quote mark and no
closing one. The fixture keeps the source text unchanged and adds
`{ kind: "unclosed_quote", handling: "as_source", status: "provisional" }`, so the card shows the
source unaltered, with no added closing mark. eBible.org allows the "World English Bible" name only on
unaltered text, and an added quote mark would be an alteration shown next to that name.
`close_at_end` and `drop_marks` stay available for the founder's review (open question 3).

### Review status and versions

- `draft`: being written or edited. Visible only to builds with content preview on (open question 4).
- `reviewed`: approved by the founder / theology reviewer; ready to publish.
- `published`: served to users. **Immutable**: any change makes a new content version, starting
  again at `draft`.
- Unit 1 stays `draft` and version 1 until the founder reviews it (EXECUTION_PLAN §6).

## Invariants

1. Verse text comes only from the edition's source files, through the seeding script or a copy
   checked against the reviewed content doc (the fixture test). Never generated or typed from memory.
2. Every passage's verses exist in the bundle for every edition in the bundle, and the bundle has no
   other verses.
3. A passage's chunks, joined and normalized, equal its normalized text.
4. Every confession is `kind: "paraphrase"`.
5. Every `Localized` field has the default locale `en`; every key is a valid locale id.
6. Every `PerEdition` key is an edition in the bundle.
7. Passage slugs are derived from their reference (`passageSlug()`); unit `passages` lists them in
   `position` order.
8. A `published` content version never changes.
9. No user-facing English in types or app code: book and edition names come from string keys
   (`bible.books.<USFM>`, `bible.editions.<id>`), UI labels from the i18n files.

## Error and offline behaviour

- The device downloads one bundle per unit and caches it. Learning and alarm recital work fully
  offline from the cache.
- An alarm's verse is stored in the native alarm offline cache when the alarm is scheduled (native
  alarm contract), so a ringing alarm never waits for content.
- If a newer content version is published while the user is offline, the cached version is used
  until the next sync. Settlement records the version the user actually practised.
- A bundle that fails validation is rejected and the previous cached version is kept. The client
  reports a `content_invalid` diagnostic (no content text in the report).
- A bundle with an unknown `schemaVersion` major number is ignored; the app keeps the cached one.

## What changes in the database

Today the new project has no content tables. Verses are free text on `alarms.verse_ref` /
`verse_text`, `wake_history.verse_ref` / `verse_text` and `verse_stats.verse_ref` / `verse_text`. The
`verses` Edge Function generates verse text with AI, which D-008 removes. Under this contract:

- Verse text lives in `bible_verses`, seeded from the `engwebp` USFM files.
- Content lives in the tables below. User-progress tables reference `passage_path`, not free-text
  references.
- Copies of verse text on `alarms`, `wake_history` and `verse_stats` go away. The device's offline
  cache keeps its own copy.
- The `verses` Edge Function is retired once content is served from these tables (G2).

**Draft SQL (not applied in G1).** It uses the domains from the IDs contract.

```sql
create table public.bible_editions (
  id             public.bible_edition_id primary key,
  locale         public.locale_id not null,
  name_key       text not null,
  text_direction text not null default 'ltr' check (text_direction in ('ltr', 'rtl')),
  source_url     text not null,
  retrieved_on   date not null,
  license        text not null check (license in ('public_domain'))
);

create table public.bible_verses (
  edition_id public.bible_edition_id not null references public.bible_editions(id),
  book       public.usfm_book not null,
  chapter    smallint not null check (chapter > 0),
  verse      smallint not null check (verse > 0),
  text       text not null check (text = btrim(text) and text <> ''),
  primary key (edition_id, book, chapter, verse)
);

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
  chapter      smallint not null,
  verse        smallint not null,
  end_chapter  smallint,
  end_verse    smallint,
  foreign key (pathway_slug, unit_slug) references public.content_units(pathway_slug, slug),
  unique (pathway_slug, unit_slug, slug),
  check (passage_path = pathway_slug || '/' || unit_slug || '/' || slug)
);

-- One row per unit version. The bundle is the ContentBundle JSON, including verse text copied
-- from bible_verses at publish time (the publish step checks they are equal).
create table public.content_unit_versions (
  pathway_slug  public.content_slug not null,
  unit_slug     public.unit_slug not null,
  version       integer not null check (version >= 1),
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed', 'published')),
  bundle        jsonb not null,
  bundle_sha256 text not null,
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz,
  published_at  timestamptz,
  primary key (pathway_slug, unit_slug, version),
  foreign key (pathway_slug, unit_slug) references public.content_units(pathway_slug, slug),
  check (review_status <> 'published' or published_at is not null)
);

-- Published versions are immutable.
create or replace function private.content_unit_versions_immutable()
returns trigger language plpgsql as $$
begin
  if old.review_status = 'published' then
    raise exception 'published content versions are immutable; create a new version';
  end if;
  return new;
end;
$$;

create trigger content_unit_versions_immutable
  before update or delete on public.content_unit_versions
  for each row execute function private.content_unit_versions_immutable();

-- Read-only for clients; writes only by the service role (seeding / publishing).
alter table public.bible_editions        enable row level security;
alter table public.bible_verses          enable row level security;
alter table public.content_pathways      enable row level security;
alter table public.content_units         enable row level security;
alter table public.content_passages      enable row level security;
alter table public.content_unit_versions enable row level security;

create policy "Anyone can read editions" on public.bible_editions for select to anon, authenticated using (true);
create policy "Anyone can read verses"   on public.bible_verses   for select to anon, authenticated using (true);
create policy "Anyone can read pathways" on public.content_pathways for select to anon, authenticated using (true);
create policy "Anyone can read units"    on public.content_units    for select to anon, authenticated using (true);
create policy "Anyone can read passages" on public.content_passages for select to anon, authenticated using (true);
create policy "Published versions, or drafts when content preview is on"
  on public.content_unit_versions for select to anon, authenticated
  using (
    review_status = 'published'
    or exists (select 1 from public.feature_flags f where f.key = 'content_preview' and f.value)
  );
```

## Out of scope

- The exercise engine, scheduler and scoring algorithm (A2). This contract fixes only the data they
  read and the normalization they must match.
- Seeding verse text from the `engwebp` USFM files (A1, G2).
- Per-user progress, mastery and review state (reward settlement contract and A2's G2 work).
- Flight (adventure) content (A4) and companion copy.
- UI strings (i18n string files, A5).

## Open questions

| # | Question | Recommended default (provisional) |
|---|---|---|
| 1 | The content doc shows quotes and apostrophes straight; the `engwebp` source uses curly ones. Which goes in the database? | **The source's curly forms**, seeded from the USFM files in G2 (unaltered text, D-008). The fixture copies the reviewed doc exactly, as the ticket asks. Scoring normalizes quote style, so the two are equivalent for matching. When G2 seeding lands, the fixture test compares after unifying quote characters only. |
| 2 | Chunks per edition or per locale? | **Per edition.** Chunks split one edition's exact wording; two editions in one language would split differently. The edition carries its locale, so this still meets D-009. |
| 3 | Jeremiah 31:3 on a standalone card: show the source as is, close the quote, or drop both marks? | **`as_source`**: the unaltered source, with its unclosed quote, because the "World English Bible" name may be used only with unaltered text. `close_at_end` and `drop_marks` stay options for the founder's review. The spoken and scored words are the same in every case. (Changed from `close_at_end` after A0's review of #12.) |
| 4 | How do G2 builds see `draft` Unit 1 before it is reviewed? | **A `content_preview` feature flag**, on in the new project during G2–G3 and turned off before release. |
| 5 | Store localized fields as `jsonb` keyed by locale, or as separate translation rows? | **`jsonb` inside the immutable unit bundle.** Adding a locale is a new content version, which also gets the new text reviewed. Separate rows can come later if translators need a tool. |

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.2.0 | 2026-12-24 | Adds the optional `pathway.use`. `"confession"` marks a pathway whose passages are only for Confess (Gratitude), so it is never a branch of the Scripture tree. Absent means both. Older bundles stay valid. |
| 1.1.0 | 2026-12-24 | Adds the optional `confession.themes`, a list of theme slugs from `CONFESSION_THEMES`. Backward compatible both ways: 1.0.0 bundles stay valid, and older apps ignore the field. A bundle that uses it sets `schemaVersion` to `1.1.0`. |
| 1.0.1 | 2026-12-08 | Wording only, for the dove (D-017, BW-G1-06): references to the lamb contract now point to the companion contract. No rule changes. The bundle `schemaVersion` stays `1.0.0`. |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-01). |
