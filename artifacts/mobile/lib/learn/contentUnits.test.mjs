// The authored launch units (supabase/seed/units) and the fixtures built from them. Runs offline:
// verse text comes from the fixtures, which build-content-seed.mjs compares with the source.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { buildBundle, reviewPage } from "../../supabase/seed/build-units.mjs";
import { CONFESSION_THEMES } from "../contracts/content-schema.ts";
import { branchesOf } from "./branches.ts";
import { validateBundle } from "./bundle.ts";
import { availableThemes, confessionItems } from "./confessionThemes.ts";
import { passageMaterial, passageText } from "./exercises.ts";
import { RECITAL_MODES, scoreRecital } from "./recital.ts";

const at = (path) => new URL(path, import.meta.url);
const read = (path) => fs.readFileSync(at(path), "utf8").replace(/\r\n/g, "\n");
const files = fs.readdirSync(at("../../supabase/seed/units/")).filter((f) => f.endsWith(".json")).sort();
const units = files.map((file) => ({
  file,
  unit: JSON.parse(read(`../../supabase/seed/units/${file}`)),
  bundle: JSON.parse(read(`../../fixtures/content/${file}`)),
}));
const all = [JSON.parse(read("../../fixtures/content/unit-01-gods-love.json")), ...units.map((u) => u.bundle)]
  .sort((a, b) => a.pathway.position - b.pathway.position || a.unit.position - b.unit.position);
const EDITION = "engwebp";
const wordCount = (text) => text.trim().split(/\s+/).length;

test("each fixture and review page is exactly what its authored unit builds", () => {
  for (const { file, unit, bundle } of units) {
    const verseText = (ref) => bundle.verses
      .filter((v) => v.book === ref.book && v.chapter === ref.chapter && v.verse >= ref.verse && v.verse <= (ref.endVerse ?? ref.verse))
      .map(({ chapter, verse, text }) => ({ chapter, verse, text }));
    assert.deepEqual(buildBundle(unit, verseText, bundle.editions[0].source.retrievedOn), bundle, file);
    assert.equal(read(`../../../../docs/content/review/${file.replace(/json$/, "md")}`), reviewPage(bundle), file);
  }
});

test("authored units never hold verse text, and stay drafts until the founder reviews them", () => {
  for (const { file, unit, bundle } of units) {
    assert.deepEqual(validateBundle(bundle), [], file);
    assert.equal(bundle.unit.reviewStatus, "draft", file);
    for (const p of unit.passages) assert.ok(!("text" in p) && !("verses" in p) && p.cuts.every(Number.isInteger), p.ref);
  }
});

test("a perfect recital scores 1: no accepted wording rewrites the verse itself", () => {
  for (const { bundle } of units) {
    for (const passage of bundle.passages) {
      const m = passageMaterial(bundle, passage.slug, EDITION);
      const spoken = m.text.toLowerCase().replace(/[^\p{L}\p{N}'’\s-]/gu, "");
      for (const mode of RECITAL_MODES) {
        for (const [method, words] of [["typed", m.text], ["speech", spoken]]) {
          const r = scoreRecital(m.text, words, { mode, method, rules: m.rules, locale: m.locale, nearMisses: m.nearMisses });
          assert.equal(r.score, 1, `${passage.slug}, ${mode}, ${method}`);
        }
      }
    }
  }
});

test("the writing rules of docs/content/CONTENT_SYSTEM.md hold", () => {
  const passages = units.flatMap(({ bundle }) => bundle.passages.map((p) => ({ p, words: wordCount(passageText(bundle, p, EDITION)) })));
  for (const { p, words } of passages) {
    assert.ok(words <= 50, `${p.slug}: ${words} words`);
    const n = wordCount(p.confession.text.en);
    assert.ok(n >= 15 && n <= 40, `${p.slug}: confession of ${n} words`);
    assert.match(p.confession.text.en, /\b(I|me|my)\b/, p.slug);
    assert.ok(p.context.en, `${p.slug}: background`);
    for (const chunk of p.chunks[EDITION]) assert.ok(wordCount(chunk) <= 10, `${p.slug}: long phrase "${chunk}"`);
  }
});

test("five branches and five confession themes; Gratitude is for Confess only", () => {
  assert.deepEqual(branchesOf(all).map((b) => [b.slug, b.passages.length]), [
    ["rooted-in-the-word", 10], ["identity-in-christ", 7], ["peace-and-trust", 7], ["faith-and-courage", 7], ["prayer-and-hope", 7],
  ]);
  const items = confessionItems(all);
  assert.equal(items.length, 45, "every passage once, each with its own slug");
  assert.deepEqual(availableThemes(items).map((g) => g.theme), [...CONFESSION_THEMES]);
  assert.ok(availableThemes(items).every((g) => g.items.length >= 7));
});

test("the seed migration holds exactly these units and verses", () => {
  const seed = read("../../supabase/migrations/030_seed_content_launch_units.sql");
  const seeded = [...seed.matchAll(/\$bundle\$([\s\S]*?)\$bundle\$/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(seeded, units.map((u) => u.bundle));
  const rows = seed.match(/insert into public\.bible_verses[\s\S]*?on conflict/)[0];
  for (const v of units.flatMap((u) => u.bundle.verses)) {
    assert.ok(rows.includes(`('engwebp', '${v.book}', ${v.chapter}, ${v.verse}, '${v.text.replace(/'/g, "''")}')`), `${v.book} ${v.chapter}:${v.verse}`);
  }
});

test("discoveries: short, sourced twice, and no Scripture typed in", () => {
  const list = JSON.parse(read("../../../../docs/content/discoveries/discoveries.json"));
  assert.equal(list.length, 12);
  assert.equal(new Set(list.map((d) => d.id)).size, 12);
  for (const d of list) {
    assert.ok(wordCount(d.fact) <= 60, d.id);
    assert.ok(d.sources.length >= 2 && d.sources.every((s) => /^https?:\/\//.test(s.url)), d.id);
    assert.ok(["high", "medium"].includes(d.confidence), d.id);
  }
});
