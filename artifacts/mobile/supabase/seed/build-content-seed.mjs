#!/usr/bin/env node
// Builds the content seed migration from the eBible.org `engwebp` USFM source (D-008) and the
// content fixtures in fixtures/content/.
//
//   node supabase/seed/build-content-seed.mjs --usfm <dir with *engwebp.usfm> \
//     --source-sha256 <sha256 of engwebp_usfm.zip> --retrieved-on YYYY-MM-DD --out <migration.sql> \
//     [--only <fixture.json,fixture.json>]
//
// `--only` seeds just those fixtures, for a migration that adds units to a seeded database.
//
// Get the source with:
//   curl -sSLf -o engwebp_usfm.zip https://ebible.org/Scriptures/engwebp_usfm.zip
//   unzip engwebp_usfm.zip -d usfm
//
// Verse text in the migration comes only from the USFM files. Each fixture verse must equal the
// source after unifying quote characters (content schema open question 1: the fixture copies the
// reviewed doc's straight quotes, the source has curly ones). The bundle stored in
// content_unit_versions is the fixture with its verses replaced by the source text.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expandRef, parseUsfmBook } from "./usfm.mjs";

const MOBILE_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FIXTURE_DIR = join(MOBILE_ROOT, "fixtures", "content");

/** Quote style only: the one difference allowed between a fixture and the source. */
export const unifyQuotes = (text) => text.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');

const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key.startsWith("--") || argv[i + 1] === undefined) throw new Error(`bad argument ${key}`);
    args[key.slice(2)] = argv[i + 1];
  }
  for (const required of ["usfm", "out", "source-sha256", "retrieved-on"]) {
    if (!args[required]) throw new Error(`--${required} is required`);
  }
  return args;
}

function loadSource(dir) {
  const books = new Map();
  for (const file of readdirSync(dir)) {
    if (!/^\d+-[0-9A-Z]{3}engwebp\.usfm$/.test(file) || /-(FRT|GLO)engwebp/.test(file)) continue;
    const { book, verses } = parseUsfmBook(readFileSync(join(dir, file), "utf8"));
    books.set(book, verses);
  }
  if (books.size !== 66) throw new Error(`expected 66 books in ${dir}, found ${books.size}`);
  return books;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const books = loadSource(args.usfm);
  const only = args.only?.split(",");
  const missing = only?.filter((f) => !readdirSync(FIXTURE_DIR).includes(f)) ?? [];
  if (missing.length) throw new Error(`no such fixture: ${missing.join(", ")}`);
  const fixtures = readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith(".json") && (!only || only.includes(f)))
    .sort()
    .map((f) => ({ file: f, bundle: JSON.parse(readFileSync(join(FIXTURE_DIR, f), "utf8")) }));

  const verseRows = new Map(); // "engwebp|JHN|3|16" -> row
  const editions = new Map();
  const statements = [];

  for (const { file, bundle } of fixtures) {
    for (const edition of bundle.editions) {
      if (edition.id !== "engwebp") throw new Error(`${file}: only engwebp is seeded from this source`);
      editions.set(edition.id, edition);
    }
    const sourceVerses = [];
    for (const passage of bundle.passages) {
      const bookVerses = books.get(passage.ref.book);
      if (!bookVerses) throw new Error(`${file}: unknown book ${passage.ref.book}`);
      for (const { chapter, verse } of expandRef(passage.ref, bookVerses)) {
        const text = bookVerses.get(`${chapter}:${verse}`);
        const row = { edition: "engwebp", book: passage.ref.book, chapter, verse, text };
        verseRows.set(`engwebp|${row.book}|${chapter}|${verse}`, row);
        sourceVerses.push(row);
      }
    }
    // The fixture's verses must be exactly the passages' verses, equal up to quote style.
    if (sourceVerses.length !== bundle.verses.length) {
      throw new Error(`${file}: fixture has ${bundle.verses.length} verses, passages need ${sourceVerses.length}`);
    }
    for (const fixtureVerse of bundle.verses) {
      const key = `${fixtureVerse.edition}|${fixtureVerse.book}|${fixtureVerse.chapter}|${fixtureVerse.verse}`;
      const source = verseRows.get(key);
      if (!source) throw new Error(`${file}: fixture verse ${key} is not in any passage`);
      if (unifyQuotes(source.text) !== unifyQuotes(fixtureVerse.text)) {
        throw new Error(`${file}: ${key} differs from the source\n  fixture: ${fixtureVerse.text}\n  source:  ${source.text}`);
      }
    }

    const { pathway, unit } = bundle;
    const seededBundle = { ...bundle, verses: sourceVerses };
    statements.push(
      `-- ${unit.contentVersionRef} (${file})`,
      `insert into public.content_pathways (slug, position, title, review_status)
values (${sqlString(pathway.slug)}, ${pathway.position}, ${sqlString(JSON.stringify(pathway.title))}::jsonb, ${sqlString(pathway.reviewStatus)})
on conflict (slug) do nothing;`,
      `insert into public.content_units (pathway_slug, slug, position)
values (${sqlString(unit.pathway)}, ${sqlString(unit.slug)}, ${unit.position})
on conflict (pathway_slug, slug) do nothing;`,
      `insert into public.content_passages (passage_path, pathway_slug, unit_slug, slug, book, chapter, verse, end_chapter, end_verse)
values
${bundle.passages
  .map((p) =>
    `  (${[p.path, unit.pathway, unit.slug, p.slug, p.ref.book].map(sqlString).join(", ")}, ${p.ref.chapter}, ${p.ref.verse}, ${p.ref.endChapter ?? "null"}, ${p.ref.endVerse ?? "null"})`,
  )
  .join(",\n")}
on conflict (passage_path) do nothing;`,
      `insert into public.content_unit_versions (pathway_slug, unit_slug, version, review_status, bundle, bundle_sha256)
select ${sqlString(unit.pathway)}, ${sqlString(unit.slug)}, ${unit.contentVersion}, ${sqlString(unit.reviewStatus)}, b.bundle,
       encode(sha256(convert_to(b.bundle::text, 'UTF8')), 'hex')
from (select $bundle$${JSON.stringify(seededBundle)}$bundle$::jsonb as bundle) as b
on conflict (pathway_slug, unit_slug, version) do nothing;`,
    );
  }

  const editionStatements = [...editions.values()].map(
    (e) => `insert into public.bible_editions (id, locale, name_key, text_direction, source_url, retrieved_on, license)
values (${[e.id, e.locale, e.nameKey, e.textDirection, e.source.url, args["retrieved-on"], e.license].map(sqlString).join(", ")})
on conflict (id) do nothing;`,
  );

  const rows = [...verseRows.values()].sort((a, b) =>
    a.book === b.book ? a.chapter - b.chapter || a.verse - b.verse : a.book.localeCompare(b.book),
  );
  const verseStatement = `insert into public.bible_verses (edition_id, book, chapter, verse, text)
values
${rows.map((r) => `  (${sqlString(r.edition)}, ${sqlString(r.book)}, ${r.chapter}, ${r.verse}, ${sqlString(r.text)})`).join(",\n")}
on conflict (edition_id, book, chapter, verse) do nothing;`;

  // A re-run must never leave different text in place silently.
  const verseCheck = `do $$
begin
  if exists (
    select 1
    from (values
${rows.map((r) => `      (${sqlString(r.edition)}, ${sqlString(r.book)}, ${r.chapter}, ${r.verse}, ${sqlString(r.text)})`).join(",\n")}
    ) as s(edition_id, book, chapter, verse, text)
    left join public.bible_verses as v
      on v.edition_id = s.edition_id and v.book = s.book and v.chapter = s.chapter and v.verse = s.verse
    where v.text is distinct from s.text
  ) then
    raise exception 'seeded verse text differs from the engwebp source';
  end if;
end;
$$;`;

  const header = `-- ──────────────────────────────────────────────────────────
-- Content seed (BW-G2-01). GENERATED by supabase/seed/build-content-seed.mjs; do not edit.
--
-- Verse text: eBible.org engwebp USFM (https://ebible.org/Scriptures/engwebp_usfm.zip,
-- retrieved ${args["retrieved-on"]}, sha256 ${args["source-sha256"]}). Public domain (D-008).
-- ${rows.length} verses: the passages of ${fixtures.map((f) => basename(f.file)).join(", ")}.
-- Content rows and draft bundles come from the same fixtures, with their verses replaced by
-- the source text.
-- ──────────────────────────────────────────────────────────
`;

  const sql = [header, ...editionStatements, "", verseStatement, "", verseCheck, "", ...statements, ""].join("\n");
  writeFileSync(args.out, sql, "utf8");
  console.log(`wrote ${args.out}: ${rows.length} verses, ${fixtures.length} unit bundle(s)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
