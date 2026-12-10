// The exercise engine (BW-G2-05): lessons and reviews for every Unit 1 passage, built only from
// the fixture's verse text, deterministic per seed, and graded correctly.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  arrangementPhrases,
  buildLesson,
  buildReview,
  firstLetterCue,
  gradeArrange,
  gradeMissingWords,
  gradeRecital,
  missingWords,
  passageMaterial,
  seededRandom,
  summarizeLesson,
  summarizeReview,
  unitWords,
} from "./exercises.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const EDITION = "engwebp";
const SLUGS = bundle.unit.passages;
const SEED = "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b";
const mat = (slug) => passageMaterial(bundle, slug, EDITION);
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}'’\s]/gu, "").replace(/\s+/g, " ").trim();
const bare = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const scriptureWords = new Set(unitWords(bundle, EDITION).map(bare));

test("passage material: text joins the verses, chunks rebuild it", () => {
  for (const slug of SLUGS) {
    const m = mat(slug);
    assert.ok(m.text.length > 0);
    assert.equal(norm(m.chunks.join(" ")), norm(m.text), slug);
    assert.equal(m.locale, "en");
    assert.equal(m.contentVersionRef, bundle.unit.contentVersionRef);
  }
  assert.equal(mat("lam-3-22-23").text.split(" ").length > mat("1jn-4-19").text.split(" ").length, true);
  assert.throws(() => passageMaterial(bundle, "nope", EDITION), /unknown passage/);
  assert.throws(() => passageMaterial(bundle, "jhn-3-16", "engkjv"), /not in the bundle/);
});

test("a lesson runs discover, learn, reconstruct, recall and ends in one unaided recall", () => {
  for (const slug of SLUGS) {
    const plan = buildLesson(bundle, slug, { edition: EDITION, seed: SEED });
    const kinds = plan.exercises.map((e) => e.kind);
    assert.equal(kinds[0], "read_aloud");
    assert.equal(kinds[1], "chunk_reveal");
    assert.equal(kinds[2], "arrange_phrases");
    assert.equal(kinds.at(-2), "first_letters");
    assert.equal(kinds.at(-1), "recall");
    assert.equal(plan.exercises.at(-1).mode, "lesson_recall");
    assert.equal(kinds.filter((k) => k === "recall").length, 1);
    const stages = plan.exercises.map((e) => e.stage);
    const rank = { discover: 0, learn: 1, reconstruct: 2, recall: 3 };
    assert.deepEqual([...stages].sort((a, b) => rank[a] - rank[b]), stages, "stages never go backwards");
    assert.equal(new Set(plan.exercises.map((e) => e.id)).size, plan.exercises.length);
    assert.ok(plan.exercises.every((e) => e.passagePath === plan.passagePath && e.edition === EDITION));
  }
  const hard = buildLesson(bundle, "rom-8-38-39", { edition: EDITION, seed: SEED });
  assert.equal(hard.exercises.filter((e) => e.kind === "missing_words").length, 3, "difficulty 5 gets an extra step");
  const easy = buildLesson(bundle, "1jn-4-19", { edition: EDITION, seed: SEED });
  assert.equal(easy.exercises.filter((e) => e.kind === "missing_words").length, 2);
});

test("lessons are deterministic per seed", () => {
  for (const slug of SLUGS) {
    const a = buildLesson(bundle, slug, { edition: EDITION, seed: SEED });
    const b = buildLesson(bundle, slug, { edition: EDITION, seed: SEED });
    assert.deepEqual(a, b);
  }
  const differs = SLUGS.some(
    (slug) =>
      JSON.stringify(buildLesson(bundle, slug, { edition: EDITION, seed: "a" }).exercises) !==
      JSON.stringify(buildLesson(bundle, slug, { edition: EDITION, seed: "b" }).exercises),
  );
  assert.ok(differs, "another seed gives another arrangement");
  const r = seededRandom("x");
  const values = Array.from({ length: 100 }, r);
  assert.ok(values.every((v) => v >= 0 && v < 1));
});

test("arrange: three to eight phrases from the chunks, shuffled, never in order", () => {
  for (const slug of SLUGS) {
    const m = mat(slug);
    const phrases = arrangementPhrases(m.chunks);
    assert.ok(phrases.length >= 3 && phrases.length <= 8, `${slug}: ${phrases.length}`);
    assert.equal(phrases.join(" "), m.chunks.join(" "), "phrases keep the text as written");
    for (let s = 0; s < 20; s++) {
      const ex = buildLesson(bundle, slug, { edition: EDITION, seed: `${SEED}${s}` }).exercises.find((e) => e.kind === "arrange_phrases");
      assert.notDeepEqual(ex.tiles.map((t) => t.id), ex.answer, `${slug} seed ${s} shuffled`);
      const byId = new Map(ex.tiles.map((t) => [t.id, t.text]));
      assert.equal(ex.answer.map((id) => byId.get(id)).join(" "), m.chunks.join(" "));
    }
  }
  assert.deepEqual(arrangementPhrases(["one two three four", "five six"]).length >= 3, true);
});

test("arrange grading: right order passes, a swap reports where", () => {
  const ex = buildLesson(bundle, "rom-5-8", { edition: EDITION, seed: SEED }).exercises.find((e) => e.kind === "arrange_phrases");
  assert.deepEqual(gradeArrange(ex, ex.answer), { correct: true, firstWrong: null });
  const swapped = [ex.answer[1], ex.answer[0], ...ex.answer.slice(2)];
  assert.deepEqual(gradeArrange(ex, swapped), { correct: false, firstWrong: 0 });
  assert.deepEqual(gradeArrange(ex, ex.answer.slice(0, -1)), { correct: false, firstWrong: ex.answer.length - 1 });
});

test("missing words: segments rebuild the passage exactly; options are Scripture words", () => {
  const words = unitWords(bundle, EDITION);
  for (const slug of SLUGS) {
    const m = mat(slug);
    for (const level of [1, 2]) {
      const ex = missingWords(m, 4, SEED, level, "choice", words);
      const rebuilt = ex.segments.map((s) => (s.kind === "text" ? s.text : s.answer)).join("");
      assert.equal(rebuilt, m.text, `${slug} level ${level}`);
      const blanks = ex.segments.filter((s) => s.kind === "blank");
      assert.ok(blanks.length >= 1);
      for (const b of blanks) {
        assert.ok(b.options.includes(b.answer));
        assert.ok(b.options.length >= 2 && b.options.length <= 4);
        assert.equal(new Set(b.options.map((o) => o.toLowerCase())).size, b.options.length, "options are distinct");
        for (const o of b.options) assert.ok(scriptureWords.has(o), `"${o}" comes from the verse text`);
        assert.ok(b.answer.length >= 3);
      }
    }
    const l1 = missingWords(m, 4, SEED, 1, "choice", words).segments.filter((s) => s.kind === "blank").length;
    const l2 = missingWords(m, 4, SEED, 2, "choice", words).segments.filter((s) => s.kind === "blank").length;
    assert.ok(l2 > l1 || l1 === 1 && l2 >= 1, `${slug}: level 2 has more blanks (${l1} vs ${l2})`);
  }
});

test("missing words grading: exact, equivalent, near spelling when typed, wrong", () => {
  const m = mat("lam-3-22-23");
  const ex = missingWords(m, 4, SEED, 2, "typed", unitWords(bundle, EDITION));
  const blanks = ex.segments.filter((s) => s.kind === "blank");
  const right = Object.fromEntries(blanks.map((b) => [b.blankId, b.answer]));
  assert.equal(gradeMissingWords(ex, right, m.rules, m.locale).correct, true);
  const upper = Object.fromEntries(blanks.map((b) => [b.blankId, b.answer.toUpperCase()]));
  assert.equal(gradeMissingWords(ex, upper, m.rules, m.locale).correct, true);
  const long = blanks.find((b) => b.answer.length >= 7) ?? blanks[0];
  const typo = { ...right, [long.blankId]: `${long.answer}x` };
  const g = gradeMissingWords(ex, typo, m.rules, m.locale);
  assert.equal(g.blanks.find((b) => b.blankId === long.blankId).close, long.answer.length >= 4);
  const wrong = { ...right, [blanks[0].blankId]: "zzzz" };
  assert.equal(gradeMissingWords(ex, wrong, m.rules, m.locale).correct, false);
  assert.equal(gradeMissingWords(ex, {}, m.rules, m.locale).correct, false);
  const choice = { ...ex, input: "choice" };
  assert.equal(gradeMissingWords(choice, typo, m.rules, m.locale).blanks.find((b) => b.blankId === long.blankId).correct, false, "choices need the exact word");
  const dont = missingWords(m, 4, "any", 2, "typed", []);
  const dontBlank = dont.segments.find((s) => s.kind === "blank" && s.answer === "don't");
  if (dontBlank) assert.equal(gradeMissingWords(dont, { [dontBlank.blankId]: "do not" }, m.rules, m.locale).blanks.find((b) => b.blankId === dontBlank.blankId).correct, true);
});

test("first-letter cues keep case and punctuation, one per word", () => {
  assert.equal(firstLetterCue("For"), "F");
  assert.equal(firstLetterCue("world,"), "w,");
  assert.equal(firstLetterCue("LORD's"), "L");
  assert.equal(firstLetterCue("God's"), "G");
  assert.equal(firstLetterCue("“Yes,"), "“Y,");
  assert.equal(firstLetterCue("faithfulness."), "f.");
  for (const slug of SLUGS) {
    const m = mat(slug);
    const ex = buildLesson(bundle, slug, { edition: EDITION, seed: SEED }).exercises.find((e) => e.kind === "first_letters");
    const words = m.text.split(/\s+/);
    assert.equal(ex.cues.length, words.length);
    ex.cues.forEach((c, i) => assert.ok(c.includes(bare(words[i])[0]), `${c} / ${words[i]}`));
    assert.equal(ex.mode, "practice");
  }
});

test("chunk reveal uses the content's chunks as written", () => {
  for (const slug of SLUGS) {
    const ex = buildLesson(bundle, slug, { edition: EDITION, seed: SEED }).exercises.find((e) => e.kind === "chunk_reveal");
    assert.deepEqual(ex.chunks, bundle.passages.find((p) => p.slug === slug).chunks.engwebp);
  }
});

test("every text an exercise shows is the edition's verse text", () => {
  for (const slug of SLUGS) {
    const m = mat(slug);
    for (const ex of buildLesson(bundle, slug, { edition: EDITION, seed: SEED, prefersTyping: true }).exercises) {
      if (ex.kind === "read_aloud") assert.equal(ex.text, m.text);
      if (ex.kind === "recall" || ex.kind === "first_letters") assert.equal(ex.expectedText, m.text);
      if (ex.kind === "arrange_phrases") for (const t of ex.tiles) assert.ok(m.text.includes(t.text));
      if (ex.kind === "missing_words") for (const s of ex.segments) if (s.kind === "text") assert.ok(m.text.includes(s.text));
    }
  }
});

test("recital steps grade through the scorer", () => {
  const m = mat("jhn-3-16");
  const r = gradeRecital(m, m.text, m.text.replace("only born", "only begotten"), "lesson_recall", "speech");
  assert.equal(r.score, 1);
  assert.equal(r.counts.near_miss, 3);
});

test("reviews get shorter as the learner gets stronger", () => {
  const kinds = (ctx) => buildReview(bundle, "rom-5-8", ctx, { edition: EDITION, seed: SEED }).exercises.map((e) => e.kind);
  assert.deepEqual(kinds({ status: "memorized", lastBand: "strong" }), ["recall"]);
  assert.deepEqual(kinds({ status: "retained", lastBand: "strong" }), ["recall"]);
  assert.deepEqual(kinds({ status: "practicing", lastBand: "strong" }), ["first_letters", "recall"]);
  assert.deepEqual(kinds({ status: "memorized", lastBand: "practice" }), ["first_letters", "recall"]);
  assert.deepEqual(kinds({ status: "memorized", lastBand: "relearn" }), ["missing_words", "first_letters", "recall"]);
  const plan = buildReview(bundle, "rom-5-8", { status: "memorized", lastBand: "strong" }, { edition: EDITION, seed: SEED });
  assert.equal(plan.exercises.at(-1).mode, "review");
});

test("lesson summary: only hint-free recall counts as unaided", () => {
  const plan = buildLesson(bundle, "1jn-4-19", { edition: EDITION, seed: SEED });
  const done = (e, extra = {}) => ({ exerciseId: e.id, kind: e.kind, completed: true, hintsUsed: 0, score: null, passed: true, ...extra });
  const recallEx = plan.exercises.at(-1);
  const results = plan.exercises.map((e) => (e.kind === "recall" ? done(e, { score: 0.875, passed: true }) : done(e)));
  assert.deepEqual(summarizeLesson(plan, results), {
    completed: true, exercisesCompleted: plan.exercises.length, exercisesTotal: plan.exercises.length,
    hintsUsed: 0, unaidedRecallScore: 0.875, unaidedRecallPassed: true,
  });
  const hinted = results.map((r) => (r.exerciseId === recallEx.id ? { ...r, hintsUsed: 1 } : r));
  const s = summarizeLesson(plan, hinted);
  assert.equal(s.unaidedRecallScore, null);
  assert.equal(s.hintsUsed, 1);
  const partial = summarizeLesson(plan, results.slice(0, 3));
  assert.equal(partial.completed, false);
  assert.equal(partial.exercisesCompleted, 3);
  const review = buildReview(bundle, "1jn-4-19", { status: "memorized", lastBand: "strong" }, { edition: EDITION, seed: SEED });
  assert.deepEqual(summarizeReview(review, [done(review.exercises[0], { score: 1, passed: true })]), {
    completed: true, recallScore: 1, passed: true, hintsUsed: 0,
  });
});

test("a brief lesson keeps one step per stage and still ends in unaided recall", () => {
  for (const slug of SLUGS) {
    const plan = buildLesson(bundle, slug, { edition: EDITION, seed: SEED, brief: true });
    assert.deepEqual(plan.exercises.map((e) => e.kind), ["read_aloud", "arrange_phrases", "missing_words", "recall"]);
    assert.deepEqual(plan.exercises.map((e) => e.stage), ["discover", "reconstruct", "reconstruct", "recall"]);
    assert.equal(plan.exercises.at(-1).mode, "lesson_recall");
    assert.equal(plan.exercises[2].level, 1);
  }
});
