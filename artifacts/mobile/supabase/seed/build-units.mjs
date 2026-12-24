#!/usr/bin/env node
// Builds content fixtures and review pages from the authored units in supabase/seed/units/ and the
// eBible.org `engwebp` source (D-008, D-041; docs/content/CONTENT_SYSTEM.md).
//
//   node supabase/seed/build-units.mjs --usfm <dir with *engwebp.usfm> --retrieved-on YYYY-MM-DD
//
// An authored unit never holds verse text. It gives each passage's reference and `cuts`: how many
// words are in each memory phrase. This script copies the verse from the source and cuts it there,
// so no phrase can differ from the verse.
//
// Writes fixtures/content/<pathway>.<unit>.json and docs/content/review/<pathway>.<unit>.md.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { USFM_BOOKS, passagePath, passageSlug, unitPath } from "../../lib/contracts/ids.ts";
import { CONTENT_SCHEMA_VERSION, NORMALIZATION_STEPS } from "../../lib/contracts/content-schema.ts";
import { normalizeText as normalizeWith } from "../../lib/learn/normalize.ts";
import { expandRef, parseUsfmBook } from "./usfm.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const EDITION = "engwebp";
const normalizeText = (text) => normalizeWith(text, NORMALIZATION_STEPS);
const BOOK_NAMES = JSON.parse(readFileSync(at("../../locales/en/common.json"), "utf8")).bible.books;

/** Contractions and compounds that score as equal, added only where a unit's text uses them. */
const EQUIVALENCES = [
  ["don't", "do not"], ["didn't", "did not"], ["haven't", "have not"], ["let's", "let us"],
  ["loving kindness", "lovingkindness"], ["self-control", "self control"],
];

export function parseRef(text) {
  const m = text.match(/^([1-3A-Z][A-Z]{2}) (\d+):(\d+)(?:-(\d+))?$/);
  if (!m || !USFM_BOOKS.includes(m[1])) throw new Error(`bad reference ${text}`);
  const ref = { book: m[1], chapter: Number(m[2]), verse: Number(m[3]) };
  return m[4] ? { ...ref, endChapter: ref.chapter, endVerse: Number(m[4]) } : ref;
}

/** Cuts the verse into phrases by word count, dropping a quote mark at a phrase's edge. */
export function cutPhrases(text, cuts) {
  const words = text.split(/\s+/);
  const total = cuts.reduce((a, b) => a + b, 0);
  if (total !== words.length) throw new Error(`cuts add up to ${total} words, the verse has ${words.length}: ${text}`);
  let from = 0;
  return cuts.map((n) => words.slice(from, (from += n)).join(" ").replace(/^[“”]+|[“”]+$/g, ""));
}

const difficultyFor = (words) => (words <= 12 ? 1 : words <= 20 ? 2 : words <= 28 ? 3 : words <= 36 ? 4 : 5);
/** A quotation that opens in the passage and closes after it. */
const opensOnly = (text) => (text.match(/“/g) ?? []).length > (text.match(/”/g) ?? []).length;

export function buildBundle(unit, verseText, retrievedOn) {
  const verses = [];
  const passages = unit.passages.map((p, i) => {
    const ref = parseRef(p.ref);
    const rows = verseText(ref);
    verses.push(...rows.map((r) => ({ edition: EDITION, book: ref.book, ...r })));
    const text = rows.map((r) => r.text).join(" ");
    const plain = normalizeText(text);
    for (const term of Object.keys(p.terms)) if (!plain.includes(normalizeText(term))) throw new Error(`${p.ref}: "${term}" is not in the verse`);
    for (const phrase of Object.keys(p.nearMisses)) if (!plain.includes(phrase)) throw new Error(`${p.ref}: "${phrase}" is not in the verse`);
    const themes = [...(unit.theme ? [unit.theme] : []), ...(p.extraThemes ?? [])];
    return {
      slug: passageSlug(ref),
      path: passagePath(unit.pathway.slug, unit.unit.slug, passageSlug(ref)),
      position: i + 1,
      ref,
      difficulty: difficultyFor(text.split(/\s+/).length),
      chunks: { [EDITION]: cutPhrases(text, p.cuts) },
      explanations: { en: Object.entries(p.terms).map(([term, meaning]) => ({ term, meaning })) },
      context: { en: p.context },
      confession: { kind: "paraphrase", text: { en: p.confession }, ...(themes.length ? { themes } : {}) },
      nearMisses: { [EDITION]: Object.entries(p.nearMisses).map(([expected, accepted]) => ({ expected, accepted })) },
      display: { [EDITION]: opensOnly(text) ? [{ kind: "unclosed_quote", handling: "as_source", status: "provisional" }] : [] },
      notes: p.reviewerNote ? [{ audience: "reviewer", text: p.reviewerNote }] : [],
    };
  });
  const all = normalizeText(verses.map((v) => v.text).join(" "));
  const path = unitPath(unit.pathway.slug, unit.unit.slug);
  return {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    pathway: { slug: unit.pathway.slug, position: unit.pathway.position, title: { en: unit.pathway.title }, reviewStatus: unit.unit.reviewStatus, ...(unit.pathway.use ? { use: unit.pathway.use } : {}) },
    unit: {
      slug: unit.unit.slug, path, pathway: unit.pathway.slug, position: unit.unit.position,
      contentVersion: unit.unit.contentVersion, contentVersionRef: `${path}@${unit.unit.contentVersion}`,
      reviewStatus: unit.unit.reviewStatus, title: { en: unit.unit.title }, passages: passages.map((p) => p.slug),
    },
    editions: [{ id: EDITION, locale: "en", nameKey: "bible.editions.engwebp", textDirection: "ltr",
      source: { url: "https://ebible.org/engwebp/", retrievedOn, format: "usfm" }, license: "public_domain" }],
    verses,
    passages,
    scoring: [{
      edition: EDITION,
      normalization: [...NORMALIZATION_STEPS],
      equivalences: EQUIVALENCES.filter((forms) => all.includes(forms[0])).map((forms) => ({ forms })),
    }],
  };
}

export function displayRef(ref) {
  const name = ref.book === "PSA" ? "Psalm" : BOOK_NAMES[ref.book]; // one psalm, not the book
  return `${name} ${ref.chapter}:${ref.verse}${ref.endVerse ? `–${ref.endVerse}` : ""}`;
}

export function reviewPage(bundle) {
  const text = (p) => bundle.verses.filter((v) => v.book === p.ref.book && v.chapter === p.ref.chapter && v.verse >= p.ref.verse && v.verse <= (p.ref.endVerse ?? p.ref.verse)).map((v) => v.text).join(" ");
  const lines = [
    `# ${bundle.pathway.title.en}: ${bundle.unit.title.en}`, "",
    `Status: **${bundle.unit.reviewStatus}**. Generated by \`supabase/seed/build-units.mjs\` from \`supabase/seed/units/\`; edit there, not here.`,
    "Verse text is the World English Bible, copied from the source. Confessions are paraphrases, never Scripture.", "",
    "For each passage, mark one: approve, change (say what) or drop.", "",
  ];
  for (const p of bundle.passages) {
    lines.push(`## ${p.position}. ${displayRef(p.ref)}`, "", `> ${text(p)}`, "",
      `- **Confession:** ${p.confession.text.en}`, `- **Background:** ${p.context.en}`,
      `- **Learned in ${p.chunks[EDITION].length} phrases:** ${p.chunks[EDITION].join(" / ")}`);
    if (p.explanations.en.length) lines.push(`- **Words explained:** ${p.explanations.en.map((e) => `*${e.term}*: ${e.meaning}`).join("; ")}`);
    for (const n of p.notes) lines.push(`- **Please check:** ${n.text}`);
    lines.push("- [ ] Approve", "");
  }
  return lines.join("\n");
}

function main() {
  const args = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map((a) => a.trim().split(/ (.*)/s).slice(0, 2)));
  if (!args.usfm || !args["retrieved-on"]) throw new Error("--usfm and --retrieved-on are required");
  const files = readdirSync(args.usfm);
  const books = new Map();
  const verseText = (ref) => {
    if (!books.has(ref.book)) {
      const file = files.find((f) => f.endsWith(`-${ref.book}engwebp.usfm`));
      if (!file) throw new Error(`no source file for ${ref.book}`);
      books.set(ref.book, parseUsfmBook(readFileSync(`${args.usfm}/${file}`, "utf8")).verses);
    }
    const verses = books.get(ref.book);
    return expandRef(ref, verses).map(({ chapter, verse }) => ({ chapter, verse, text: verses.get(`${chapter}:${verse}`) }));
  };
  const review = at("../../../../docs/content/review/");
  mkdirSync(review, { recursive: true });
  for (const file of readdirSync(at("./units/")).filter((f) => f.endsWith(".json")).sort()) {
    const bundle = buildBundle(JSON.parse(readFileSync(at(`./units/${file}`), "utf8")), verseText, args["retrieved-on"]);
    writeFileSync(at(`../../fixtures/content/${file}`), `${JSON.stringify(bundle, null, 2)}\n`);
    writeFileSync(`${review}${file.replace(/json$/, "md")}`, reviewPage(bundle));
    console.log(`${bundle.unit.contentVersionRef}: ${bundle.passages.length} passages, ${bundle.verses.length} verses`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
