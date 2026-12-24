import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CONFESSION_THEMES,
  CONTENT_SCHEMA_VERSIONS,
  DISPLAY_NOTE_KINDS,
  NORMALIZATION_STEPS,
  NOTE_AUDIENCES,
  REVIEW_STATUSES,
} from "./content-schema.ts";
import {
  BIBLE_EDITION_ID_PATTERN,
  CONTENT_VERSION_REF_PATTERN,
  DEFAULT_BIBLE_EDITION_ID,
  DEFAULT_LOCALE_ID,
  LOCALE_ID_PATTERN,
  PASSAGE_PATH_PATTERN,
  SLUG_PATTERN,
  UNIT_PATH_PATTERN,
  UNIT_SLUG_PATTERN,
  USFM_BOOKS,
  contentVersionRef,
  passagePath,
  passageSlug,
  unitPath,
} from "./ids.ts";

const DOC_URL = new URL("../../../../docs/content/rooted-in-the-word/unit-01-gods-love.md", import.meta.url);
const FIXTURE_URL = new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url);

const doc = readFileSync(DOC_URL, "utf8").replace(/\r\n/g, "\n");
const bundle = JSON.parse(readFileSync(FIXTURE_URL, "utf8"));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The NORMALIZATION_STEPS, in order. Reference behaviour for the scoring engine. */
function normalize(text) {
  return text
    .replace(/[‘’ʼ]/g, "'") // unify_apostrophes
    .toLowerCase() // lowercase
    .replace(/["“”]|(^|\s)'|'(?=\s|$)/g, "$1") // strip_quote_marks (keeps word-internal apostrophes)
    .replace(/[.,;:!?()—–]/g, " ") // strip_punctuation
    .replace(/\s+/g, " ")
    .trim(); // collapse_whitespace
}

const wordCount = (text) => text.trim().split(/\s+/).length;

function versesFor(ref, edition) {
  const endChapter = ref.endChapter ?? ref.chapter;
  const endVerse = ref.endVerse ?? ref.verse;
  return bundle.verses
    .filter((v) => v.edition === edition && v.book === ref.book)
    .filter((v) => {
      const afterStart = v.chapter > ref.chapter || (v.chapter === ref.chapter && v.verse >= ref.verse);
      const beforeEnd = v.chapter < endChapter || (v.chapter === endChapter && v.verse <= endVerse);
      return afterStart && beforeEnd;
    })
    .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
}

const passageText = (ref, edition) => versesFor(ref, edition).map((v) => v.text).join(" ");

/** Parses the content doc's passage sections. Field labels are the doc's own. */
function parseDoc(md) {
  const parts = md.split(/^## (\d+)\. (.+)$/m);
  const sections = [];
  for (let i = 1; i < parts.length; i += 3) {
    const body = parts[i + 2].split(/\n---\n/)[0];
    const web = body.match(/\*\*WEB:\*\*(.*)\n((?:\d+ .+\n)*)/);
    assert.ok(web, `section ${parts[i]} has a WEB line`);
    const verses = web[1].trim()
      ? [{ verse: null, text: web[1].trim() }]
      : web[2].trim().split("\n").map((line) => {
          const m = line.match(/^(\d+) (.+)$/);
          return { verse: Number(m[1]), text: m[2] };
        });
    const chunks = body.match(/^- \*\*Chunks:\*\* "(.+)"$/m)[1].split('" / "');
    const ex = body.match(/^- \*\*Words to explain:\*\* (.+)$/m);
    const explanations = ex
      ? ex[1].replace(/\.$/, "").split(/; (?=\*)/).map((s) => {
          const m = s.match(/^\*(.+?)\* — (.+)$/);
          return { term: m[1], meaning: m[2] };
        })
      : [];
    const context = body.match(/^- \*\*Context \(optional\):\*\* (.+)$/m)[1].split(" **Reviewer note:** ")[0];
    const confession = body.match(/^- \*\*Confession \(paraphrase\):\*\* \*"(.+)"\*$/m)[1];
    sections.push({ position: Number(parts[i]), heading: parts[i + 1], verses, chunks, explanations, context, confession });
  }
  const table = [...md.matchAll(/^\| (\d) \| (.+?) \| (\d+) \| (\d) /gm)].map((m) => ({
    position: Number(m[1]),
    words: Number(m[3]),
    difficulty: Number(m[4]),
  }));
  return { sections, table };
}

const parsed = parseDoc(doc);

/** Dependency-free structural validation of a ContentBundle. Returns a list of problems. */
function validateBundle(b) {
  const problems = [];
  const check = (cond, msg) => {
    if (!cond) problems.push(msg);
  };
  const localized = (value, where) => {
    check(value && typeof value === "object", `${where}: localized object`);
    if (!value) return;
    check(typeof value[DEFAULT_LOCALE_ID] !== "undefined", `${where}: has default locale`);
    for (const key of Object.keys(value)) check(LOCALE_ID_PATTERN.test(key), `${where}: locale key ${key}`);
  };
  const editionIds = new Set(b.editions.map((e) => e.id));
  const perEdition = (value, where) => {
    check(value && typeof value === "object", `${where}: per-edition object`);
    for (const key of Object.keys(value ?? {})) check(editionIds.has(key), `${where}: unknown edition ${key}`);
  };

  check(CONTENT_SCHEMA_VERSIONS.includes(b.schemaVersion), "schemaVersion");
  check(SLUG_PATTERN.test(b.pathway.slug), "pathway.slug");
  check(REVIEW_STATUSES.includes(b.pathway.reviewStatus), "pathway.reviewStatus");
  localized(b.pathway.title, "pathway.title");

  const u = b.unit;
  check(UNIT_SLUG_PATTERN.test(u.slug), "unit.slug");
  check(u.pathway === b.pathway.slug, "unit.pathway");
  check(u.path === unitPath(u.pathway, u.slug) && UNIT_PATH_PATTERN.test(u.path), "unit.path");
  check(Number.isInteger(u.contentVersion) && u.contentVersion >= 1, "unit.contentVersion");
  check(u.contentVersionRef === contentVersionRef(u.path, u.contentVersion), "unit.contentVersionRef");
  check(CONTENT_VERSION_REF_PATTERN.test(u.contentVersionRef), "unit.contentVersionRef pattern");
  check(REVIEW_STATUSES.includes(u.reviewStatus), "unit.reviewStatus");
  localized(u.title, "unit.title");
  check(JSON.stringify(u.passages) === JSON.stringify(b.passages.map((p) => p.slug)), "unit.passages order");

  for (const e of b.editions) {
    check(BIBLE_EDITION_ID_PATTERN.test(e.id), `edition ${e.id}: id`);
    check(LOCALE_ID_PATTERN.test(e.locale), `edition ${e.id}: locale`);
    check(e.source?.format === "usfm" && /^\d{4}-\d{2}-\d{2}$/.test(e.source?.retrievedOn ?? ""), `edition ${e.id}: source`);
  }
  const verseKeys = new Set();
  for (const v of b.verses) {
    const key = `${v.edition} ${v.book} ${v.chapter}:${v.verse}`;
    check(!verseKeys.has(key), `${key}: duplicate verse`);
    verseKeys.add(key);
    check(editionIds.has(v.edition), `${key}: edition`);
    check(USFM_BOOKS.includes(v.book), `${key}: book`);
    check(typeof v.text === "string" && v.text.length > 0 && v.text === v.text.trim(), `${key}: text`);
  }

  b.passages.forEach((p, i) => {
    const where = `passage ${p.slug}`;
    check(p.position === i + 1, `${where}: position`);
    check(p.slug === passageSlug(p.ref), `${where}: slug derived from ref`);
    check(p.path === passagePath(u.pathway, u.slug, p.slug) && PASSAGE_PATH_PATTERN.test(p.path), `${where}: path`);
    check([1, 2, 3, 4, 5].includes(p.difficulty), `${where}: difficulty`);
    perEdition(p.chunks, `${where}.chunks`);
    perEdition(p.nearMisses, `${where}.nearMisses`);
    perEdition(p.display, `${where}.display`);
    localized(p.explanations, `${where}.explanations`);
    if (p.context !== null) localized(p.context, `${where}.context`);
    check(p.confession?.kind === "paraphrase", `${where}: confession labeled paraphrase`);
    localized(p.confession?.text, `${where}.confession`);
    const themes = p.confession?.themes ?? [];
    check(Array.isArray(themes) && themes.every((x) => CONFESSION_THEMES.includes(x)) && new Set(themes).size === themes.length, `${where}: confession themes`);
    check(themes.length === 0 || b.schemaVersion !== "1.0.0", `${where}: themes need schema 1.1.0`);
    for (const n of p.notes) check(NOTE_AUDIENCES.includes(n.audience), `${where}: note audience`);
    for (const edition of editionIds) {
      const text = passageText(p.ref, edition);
      check(text.length > 0, `${where}: verse text for ${edition}`);
      check(normalize(p.chunks[edition].join(" ")) === normalize(text), `${where}: chunks rebuild the text (${edition})`);
      for (const d of p.display[edition] ?? []) check(DISPLAY_NOTE_KINDS.includes(d.kind), `${where}: display kind`);
      for (const nm of p.nearMisses[edition] ?? []) check(normalize(text).includes(nm.expected), `${where}: near-miss is in the text`);
    }
    const editionLocales = new Set(b.editions.map((e) => e.locale));
    for (const [locale, list] of Object.entries(p.explanations)) {
      if (!editionLocales.has(locale)) continue;
      const texts = b.editions.filter((e) => e.locale === locale).map((e) => normalize(passageText(p.ref, e.id)));
      for (const ex of list) check(texts.some((t) => t.includes(normalize(ex.term))), `${where}: explained term "${ex.term}" is in the text`);
    }
  });

  for (const s of b.scoring) {
    check(editionIds.has(s.edition), `scoring ${s.edition}: edition`);
    check(JSON.stringify(s.normalization) === JSON.stringify([...NORMALIZATION_STEPS]), `scoring ${s.edition}: normalization order`);
    for (const eq of s.equivalences) {
      check(eq.forms.length >= 2, `scoring ${s.edition}: equivalence has two forms`);
      for (const f of eq.forms) check(f === normalize(f), `scoring ${s.edition}: "${f}" is normalized`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test("the Unit 1 fixture validates against the content schema", () => {
  assert.deepEqual(validateBundle(bundle), []);
});

test("the content doc has six passages and the fixture has the same six, in order", () => {
  assert.equal(parsed.sections.length, 6);
  assert.equal(bundle.passages.length, parsed.sections.length);
  assert.deepEqual(bundle.unit.passages, ["jhn-3-16", "1jn-4-19", "rom-5-8", "jer-31-3", "lam-3-22-23", "rom-8-38-39"]);
});

test("fixture verse text is copied exactly from the content doc (never typed from memory, D-008)", () => {
  parsed.sections.forEach((section, i) => {
    const passage = bundle.passages[i];
    const verses = versesFor(passage.ref, DEFAULT_BIBLE_EDITION_ID);
    assert.equal(verses.length, section.verses.length, `${passage.slug}: verse count`);
    section.verses.forEach((docVerse, j) => {
      if (docVerse.verse !== null) assert.equal(verses[j].verse, docVerse.verse, `${passage.slug}: verse number`);
      assert.equal(verses[j].text, docVerse.text, `${passage.slug}: verse ${verses[j].verse} text`);
    });
  });
  const covered = bundle.passages.reduce((n, p) => n + versesFor(p.ref, DEFAULT_BIBLE_EDITION_ID).length, 0);
  assert.equal(bundle.verses.length, covered, "no verses beyond the passages");
});

test("fixture chunks, explanations, context and confessions match the content doc", () => {
  parsed.sections.forEach((section, i) => {
    const p = bundle.passages[i];
    assert.deepEqual(p.chunks.engwebp, section.chunks, `${p.slug}: chunks`);
    assert.deepEqual(p.explanations.en, section.explanations, `${p.slug}: explanations`);
    assert.equal(p.context.en, section.context, `${p.slug}: context`);
    assert.equal(p.confession.text.en, section.confession, `${p.slug}: confession`);
  });
});

test("word counts and difficulty match the content doc's table", () => {
  assert.equal(parsed.table.length, 6);
  parsed.table.forEach((row, i) => {
    const p = bundle.passages[i];
    assert.equal(wordCount(passageText(p.ref, DEFAULT_BIBLE_EDITION_ID)), row.words, `${p.slug}: words`);
    assert.equal(p.difficulty, row.difficulty, `${p.slug}: difficulty`);
  });
});

test("Unit 1 stays draft until the founder reviews it", () => {
  assert.equal(bundle.unit.reviewStatus, "draft");
  assert.equal(bundle.pathway.reviewStatus, "draft");
  assert.equal(bundle.unit.contentVersion, 1);
});

test("Unit 1 uses only engwebp and en (D-008, D-009)", () => {
  assert.deepEqual(bundle.editions.map((e) => e.id), ["engwebp"]);
  assert.equal(bundle.editions[0].locale, "en");
  assert.ok(bundle.verses.every((v) => v.edition === "engwebp"));
});

test("scoring equivalences from the content doc are present", () => {
  const forms = bundle.scoring[0].equivalences.map((e) => e.forms);
  assert.ok(forms.some((f) => f.includes("don't") && f.includes("do not")));
  assert.ok(forms.some((f) => f.includes("loving kindness") && f.includes("lovingkindness")));
  // LORD's = Lord's needs no entry: lowercasing already makes them equal.
  assert.equal(normalize("the LORD's"), normalize("the Lord’s"));
  const john = bundle.passages[0];
  assert.deepEqual(john.nearMisses.engwebp[0].accepted, ["only begotten son", "one and only son"]);
});

test("Jeremiah 31:3 keeps the source's unclosed quote, shown as the source until the reviewer decides", () => {
  const jer = bundle.passages.find((p) => p.slug === "jer-31-3");
  const text = passageText(jer.ref, "engwebp");
  assert.equal((text.match(/"/g) ?? []).length, 1, "source has one opening quote mark");
  assert.deepEqual(jer.display.engwebp, [{ kind: "unclosed_quote", handling: "as_source", status: "provisional" }]);
});

test("normalization keeps word-internal apostrophes and drops quotes and punctuation", () => {
  assert.equal(normalize("saying, “Yes, I have"), "saying yes i have");
  assert.equal(normalize("his mercies don’t fail."), "his mercies don't fail");
  assert.equal(normalize("'quoted' words"), "quoted words");
});

test("the validator rejects broken bundles", () => {
  const broken = structuredClone(bundle);
  broken.passages[0].chunks.engwebp = ["For God so loved the world,"];
  broken.passages[1].confession.kind = "scripture";
  broken.passages[2].slug = "romans-5-8";
  broken.unit.title = { fr: "L'amour de Dieu" };
  const problems = validateBundle(broken);
  assert.ok(problems.some((m) => m.includes("jhn-3-16: chunks rebuild the text")));
  assert.ok(problems.some((m) => m.includes("1jn-4-19: confession labeled paraphrase")));
  assert.ok(problems.some((m) => m.includes("romans-5-8: slug derived from ref")));
  assert.ok(problems.some((m) => m.includes("unit.title: has default locale")));
});

test("1.1.0: confession themes are optional, from the one list, and need the new version", () => {
  assert.equal(bundle.schemaVersion, "1.0.0");
  assert.deepEqual(validateBundle(bundle), []);
  const themed = structuredClone(bundle);
  themed.schemaVersion = "1.1.0";
  themed.passages[0].confession.themes = ["gratitude", "peace-and-trust"];
  assert.deepEqual(validateBundle(themed), []);
  assert.equal(validateBundle({ ...themed, schemaVersion: "1.0.0" }).length, 1);
  themed.passages[0].confession.themes = ["prosperity"];
  assert.equal(validateBundle(themed).length, 1);
});
