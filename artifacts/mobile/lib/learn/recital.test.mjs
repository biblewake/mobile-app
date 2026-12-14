// Recital scoring and the offline fallback plan (BW-G2-05), against the Unit 1 fixture.
// Every transcript here is made from the fixture's verse text by a transformation (drop,
// swap, add, misspell), so no Scripture is typed by hand.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  MAX_SPEECH_TRIES,
  PASS_RULES,
  RECITAL_MODES,
  alarmOutcomeFor,
  bandFor,
  bestAttempt,
  passMarkFor,
  planRecitalInput,
  SCORING_VERSION,
  recitalEvidence,
  scoreRecital,
} from "./recital.ts";
import { passageMaterial } from "./exercises.ts";

/**
 * The legacy matcher this scorer replaced (utils/verseMatch.ts, removed in BW-G2-08): words
 * matched as a bag, in any order, out of the expected count, passing at 0.70. Kept here only to
 * show what it let through.
 */
function checkVerseAccuracy(spoken, target) {
  const tokens = (t) => t.toLowerCase().replace(/[^a-z0-9\s']/g, "").split(/\s+/).filter(Boolean);
  const expected = tokens(target);
  if (expected.length === 0) return 0;
  const bag = new Set(expected);
  let matches = 0;
  for (const w of tokens(spoken)) if (bag.has(w)) { matches++; bag.delete(w); }
  return matches / expected.length;
}

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const EDITION = "engwebp";
const material = Object.fromEntries(bundle.unit.passages.map((slug) => [slug, passageMaterial(bundle, slug, EDITION)]));
const SLUGS = bundle.unit.passages;

function score(slug, transcript, { mode = "review", method = "speech" } = {}) {
  const m = material[slug];
  return scoreRecital(m.text, transcript, { mode, method, rules: m.rules, locale: m.locale, nearMisses: m.nearMisses });
}

/** How a transcriber writes speech: lower case, no punctuation. */
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}'’\s]/gu, "").replace(/\s+/g, " ").trim();
const words = (text) => text.split(/\s+/);
const replaceWord = (text, from, to) => {
  assert.ok(text.includes(from), `fixture text contains "${from}"`);
  return text.replace(from, to);
};

test("every Unit 1 passage recited exactly scores 1 and passes in every mode, spoken or typed", () => {
  for (const slug of SLUGS) {
    for (const mode of RECITAL_MODES) {
      for (const method of ["speech", "typed"]) {
        const r = score(slug, material[slug].text, { mode, method });
        assert.equal(r.score, 1, `${slug} ${mode} ${method}`);
        assert.equal(r.passed, true);
        assert.equal(r.band, "strong");
        assert.ok(r.words.every((w) => w.status === "correct"));
      }
    }
  }
});

test("transcriber style (no case, no punctuation, curly or straight apostrophes) scores 1", () => {
  for (const slug of SLUGS) {
    const text = material[slug].text;
    assert.equal(score(slug, plain(text)).score, 1, slug);
    assert.equal(score(slug, plain(text).replace(/'/g, "’")).score, 1, slug);
    assert.equal(score(slug, material[slug].chunks.join(" ")).score, 1, `${slug} from chunks`);
  }
});

test("word order matters: shuffled chunks and reversed words fail, where the legacy bag-of-words passed", () => {
  for (const slug of SLUGS) {
    const { text, chunks } = material[slug];
    const reversed = words(text).reverse().join(" ");
    assert.ok(checkVerseAccuracy(reversed, text) >= 0.7, `legacy matcher passes ${slug} reversed`);
    const r = score(slug, reversed);
    assert.ok(r.score < 0.5, `${slug} reversed scored ${r.score}`);
    assert.equal(r.passed, false);
    if (chunks.length >= 3) {
      const swapped = [...chunks.slice(1), chunks[0]].join(" ");
      const s = score(slug, swapped, { mode: "alarm_memory" });
      // The moved chunk counts as missing where it belongs; said at the end, it earns nothing.
      const share = s.counts.missed / s.expectedTokens;
      assert.deepEqual(s.words.filter((w) => w.status === "missed").map((w) => w.text), words(chunks[0]), `${slug}: the moved chunk is missed`);
      assert.ok(s.score <= 1 - share + 0.001, `${slug} with the first chunk moved last scored ${s.score}`);
      if (share > 0.15) assert.equal(s.passed, false, slug);
    }
  }
});

test("a reference before and an amen after are free; extra words inside cost", () => {
  const text = material["jhn-3-16"].text;
  assert.equal(score("jhn-3-16", `John three sixteen ${plain(text)} amen`).score, 1);
  assert.equal(score("jhn-3-16", `John 3 16 ${plain(text)}`).score, 1);
  const w = words(plain(text));
  const inside = [...w.slice(0, 8), "really", "truly", ...w.slice(8)].join(" ");
  const r = score("jhn-3-16", inside);
  assert.equal(r.extraWords, 2);
  assert.ok(r.score < 1 && r.score > 0.9, `two extra words: ${r.score}`);
});

test("hesitations are ignored and a false start is free", () => {
  const text = plain(material["rom-5-8"].text);
  const w = words(text);
  const hesitant = [w[0], "um", ...w.slice(1, 5), "uh", ...w.slice(5)].join(" ");
  assert.equal(score("rom-5-8", hesitant).score, 1);
  const falseStart = [...w.slice(0, 3), ...w].join(" ");
  assert.equal(score("rom-5-8", falseStart).score, 1);
});

test("equivalences from the content: don't = do not, lovingkindness forms", () => {
  const lam = material["lam-3-22-23"].text;
  const spoken = replaceWord(replaceWord(lam, "don't", "do not"), "loving kindnesses", "lovingkindnesses");
  const r = score("lam-3-22-23", spoken);
  assert.equal(r.score, 1);
  assert.equal(r.words.find((x) => x.text === "don't").status, "correct");
  const jer = material["jer-31-3"].text;
  assert.equal(score("jer-31-3", replaceWord(jer, "loving kindness", "lovingkindness")).score, 1);
  assert.equal(score("jer-31-3", replaceWord(jer, "loving kindness", "loving-kindness")).score, 1);
});

test("built-in contractions: it's = it is", () => {
  const lam = material["lam-3-22-23"].text;
  assert.equal(score("lam-3-22-23", replaceWord(lam, "It is", "It's")).score, 1);
});

test("homophones count in speech but are a near spelling when typed", () => {
  const lam = material["lam-3-22-23"].text;
  const mourning = replaceWord(lam, "morning", "mourning");
  assert.equal(score("lam-3-22-23", mourning, { method: "speech" }).score, 1);
  const typed = score("lam-3-22-23", mourning, { method: "typed" });
  assert.equal(typed.words.find((x) => x.text === "morning.").status, "close");
  assert.ok(typed.score > 0.97 && typed.score < 1);
  const john = material["jhn-3-16"].text;
  assert.equal(score("jhn-3-16", replaceWord(john, "Son", "sun")).score, 1);
});

test("a compound split or joined by the transcriber still matches", () => {
  const jer = material["jer-31-3"].text;
  assert.equal(score("jer-31-3", replaceWord(jer, "everlasting", "ever lasting")).score, 1);
  const john = material["jhn-3-16"].text;
  assert.equal(score("jhn-3-16", replaceWord(john, "whoever", "who ever")).score, 1);
  const rom = material["rom-5-8"].text;
  assert.equal(score("rom-5-8", replaceWord(rom, "toward us", "towardus")).score, 1);
});

test("a near spelling (commends / commands) costs a quarter word, not a whole one", () => {
  const rom = material["rom-5-8"].text;
  const r = score("rom-5-8", replaceWord(rom, "commends", "commands"));
  assert.equal(r.counts.close, 1);
  assert.equal(r.words.find((x) => x.text === "commends").status, "close");
  assert.ok(r.score >= 0.98 && r.passed);
});

test("John 3:16 near-misses: full credit in a lesson, half in a review, both pass", () => {
  const john = material["jhn-3-16"].text;
  for (const other of ["only begotten", "one and only"]) {
    const spoken = replaceWord(john, "only born", other);
    const lesson = score("jhn-3-16", spoken, { mode: "lesson_recall" });
    assert.equal(lesson.score, 1, other);
    assert.equal(lesson.counts.near_miss, 3);
    assert.ok(lesson.words.filter((w) => w.status === "near_miss").map((w) => w.text).join(" ").startsWith("only born"));
    const review = score("jhn-3-16", spoken, { mode: "review" });
    assert.ok(review.score < 1 && review.score >= 0.9 && review.passed, `${other}: ${review.score}`);
  }
});

test("short passages allow one slip; two slips fail (1 John 4:19)", () => {
  const w = words(material["1jn-4-19"].text);
  assert.equal(w.length, 8);
  assert.equal(passMarkFor("lesson_recall", 8), 0.875);
  const oneMissing = [...w.slice(0, 3), ...w.slice(4)].join(" ");
  const r1 = score("1jn-4-19", oneMissing, { mode: "lesson_recall" });
  assert.equal(r1.score, 0.875);
  assert.equal(r1.passed, true);
  assert.equal(r1.words[3].status, "missed");
  const twoMissing = [...w.slice(0, 3), ...w.slice(5)].join(" ");
  assert.equal(score("1jn-4-19", twoMissing, { mode: "lesson_recall" }).passed, false);
});

test("pass marks per mode", () => {
  assert.equal(passMarkFor("review", 40), 0.9);
  assert.equal(passMarkFor("alarm_memory", 40), 0.85);
  assert.equal(passMarkFor("practice", 5), 0.7);
  assert.equal(passMarkFor("review", 3), 0.75, "never below the minimum");
  assert.equal(PASS_RULES.practice.unaided, false);
  assert.equal(bandFor(0.9), "strong");
  assert.equal(bandFor(0.89), "practice");
  assert.equal(bandFor(0.69), "relearn");
  assert.equal(bandFor(null), "nothing_heard");
});

test("partial speech fails with the missing words marked", () => {
  const w = words(material["rom-8-38-39"].text);
  const half = w.slice(0, Math.floor(w.length / 2)).join(" ");
  const r = score("rom-8-38-39", half, { mode: "alarm_memory" });
  assert.equal(r.passed, false);
  assert.equal(r.band, "relearn");
  assert.equal(r.words.at(-1).status, "missed");
  assert.equal(alarmOutcomeFor(r), "recited_failed");
});

test("a wrong word in place is `wrong`; a dropped one is `missed`", () => {
  const rom = material["rom-5-8"].text;
  const r = score("rom-5-8", replaceWord(rom, "sinners", "people"));
  assert.equal(r.words.find((x) => x.text === "sinners,").status, "wrong");
  assert.equal(r.counts.wrong, 1);
});

test("nothing heard: silence or only hesitations gives no score and no outcome", () => {
  for (const transcript of ["", "   ", "um uh hmm"]) {
    const r = score("jhn-3-16", transcript, { mode: "alarm_memory" });
    assert.equal(r.score, null);
    assert.equal(r.heard, false);
    assert.equal(r.passed, false);
    assert.equal(r.band, "nothing_heard");
    assert.equal(alarmOutcomeFor(r), null);
  }
});

test("scores stay within 0..1 for noisy transcripts made from unit words", () => {
  const pool = SLUGS.flatMap((s) => words(material[s].text));
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 200; i++) {
    const slug = SLUGS[i % SLUGS.length];
    const n = Math.floor(rand() * 60);
    const transcript = Array.from({ length: n }, () => pool[Math.floor(rand() * pool.length)]).join(" ");
    const r = score(slug, transcript);
    if (r.score !== null) assert.ok(r.score >= 0 && r.score <= 1, `${r.score}`);
    assert.equal(r.words.length, words(material[slug].text).length);
  }
});

test("the longest passage scores quickly", () => {
  const text = material["rom-8-38-39"].text;
  const long = `${text} ${text} ${text}`;
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) score("rom-8-38-39", long);
  assert.ok((performance.now() - t0) / 20 < 50);
});

test("evidence is scores only: no transcript or words", () => {
  const r = score("1jn-4-19", material["1jn-4-19"].text, { mode: "alarm_memory" });
  const e = recitalEvidence(r, { attempts: 2, hintsUsed: 0, scoredOffline: true });
  assert.deepEqual(Object.keys(e).sort(), ["attempts", "hintsUsed", "method", "passMark", "score", "scoredOffline", "scoringVersion"]);
  assert.deepEqual(e, { method: "speech", score: 1, passMark: 0.85, scoredOffline: true, attempts: 2, hintsUsed: 0, scoringVersion: SCORING_VERSION });
  assert.deepEqual(recitalEvidence(null, { attempts: 0, hintsUsed: 0, scoredOffline: false }), {
    method: "none", score: null, passMark: null, scoredOffline: false, attempts: 0, hintsUsed: 0,
  });
  assert.equal(alarmOutcomeFor(r), "recited_passed");
});

test("best attempt keeps the highest score", () => {
  const text = material["rom-5-8"].text;
  const a = score("rom-5-8", words(text).slice(0, 5).join(" "));
  const b = score("rom-5-8", text);
  const none = score("rom-5-8", "");
  assert.equal(bestAttempt([a, none, b]), b);
  assert.equal(bestAttempt([none]), null);
});

// ---------------------------------------------------------------------------
// Offline fallback

const online = { online: true, microphone: "granted", prefersTyping: false, failures: [] };

test("fallback: speech first when online with a microphone", () => {
  assert.deepEqual(planRecitalInput(online), { method: "speech", scoredOffline: false, reason: "speech", speechAvailable: true });
});

test("fallback: offline goes straight to typed recall, scored offline", () => {
  assert.deepEqual(planRecitalInput({ ...online, online: false }), {
    method: "typed", scoredOffline: true, reason: "offline", speechAvailable: false,
  });
});

test("fallback: a request that never reached the server means offline: typed now, scored offline", () => {
  assert.deepEqual(planRecitalInput({ ...online, failures: ["network"] }), {
    method: "typed", scoredOffline: true, reason: "offline", speechAvailable: false,
  });
  assert.equal(planRecitalInput({ ...online, failures: ["timeout", "network"] }).reason, "offline");
});

test("fallback: a slow or failing server gets one more spoken try, then typed (scored offline)", () => {
  const once = planRecitalInput({ ...online, failures: ["timeout"] });
  assert.equal(once.method, "speech");
  assert.equal(once.reason, "retry_speech");
  const twice = planRecitalInput({ ...online, failures: ["timeout", "server"] });
  assert.equal(twice.method, "typed");
  assert.equal(twice.scoredOffline, true);
  assert.equal(twice.reason, "too_many_tries");
  assert.equal(MAX_SPEECH_TRIES, 2);
});

test("fallback: session, auth or a missing function means typed now", () => {
  for (const failure of ["session", "unauthorized", "not_found", "invalid_response"]) {
    const plan = planRecitalInput({ ...online, failures: [failure] });
    assert.equal(plan.method, "typed", failure);
    assert.equal(plan.scoredOffline, true);
    assert.equal(plan.reason, ["session", "unauthorized"].includes(failure) ? "session_unavailable" : "transcription_unavailable");
  }
});

test("fallback: saying nothing twice offers typing, but it isn't offline scoring", () => {
  const plan = planRecitalInput({ ...online, failures: ["empty_transcript", "bad_audio"] });
  assert.equal(plan.method, "typed");
  assert.equal(plan.scoredOffline, false);
});

test("fallback: microphone denied or typing preferred", () => {
  assert.equal(planRecitalInput({ ...online, microphone: "denied" }).reason, "no_microphone");
  const typing = planRecitalInput({ ...online, prefersTyping: true });
  assert.equal(typing.method, "typed");
  assert.equal(typing.scoredOffline, false);
  assert.equal(typing.speechAvailable, true);
});

test("typed recall offline is scored by the same scorer", () => {
  const text = material["lam-3-22-23"].text;
  const r = score("lam-3-22-23", plain(text), { mode: "alarm_memory", method: "typed" });
  assert.equal(r.method, "typed");
  assert.equal(r.passed, true);
  assert.equal(recitalEvidence(r, { attempts: 1, hintsUsed: 0, scoredOffline: true }).method, "typed");
});
