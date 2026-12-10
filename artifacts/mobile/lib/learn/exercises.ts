/**
 * Exercise engine (BW-G2-05): builds a lesson or a review for one passage from a content bundle,
 * and grades the answers. Pure data and functions; the screens (BW-G2-08, A5) render them.
 *
 * Templates (playbook, "Exercise engine"): read aloud, chunked practice, phrase arrangement,
 * missing words, first-letter hints and unaided recall. Lifecycle stages: discover, learn,
 * reconstruct, recall. Every word an exercise shows comes from the bundle's verse text for the
 * edition (D-008): blanks, tiles, cues and wrong options are cut from Scripture text, never
 * written. Generation is deterministic for a given seed, so a lesson rebuilt after the app
 * restarts is the same lesson.
 */
import type { ContentBundle, NearMiss, Passage, ScoringRules } from "../contracts/content-schema.ts";
import type { PassagePath, PassageRef } from "../contracts/ids.ts";
import { equivalenceTable, isNearSpelling, tokenize } from "./normalize.ts";
import { scoreRecital, type RecitalMethod, type RecitalMode, type RecitalScore } from "./recital.ts";

// ---------------------------------------------------------------------------
// Content access

/** The verse text of a passage in one edition, verses joined by one space (content schema). */
export function passageText(bundle: ContentBundle, passage: Passage, edition: string): string {
  const { book, chapter, verse } = passage.ref;
  const endChapter = passage.ref.endChapter ?? chapter;
  const endVerse = passage.ref.endVerse ?? verse;
  return bundle.verses
    .filter(
      (v) =>
        v.edition === edition &&
        v.book === book &&
        (v.chapter > chapter || (v.chapter === chapter && v.verse >= verse)) &&
        (v.chapter < endChapter || (v.chapter === endChapter && v.verse <= endVerse)),
    )
    .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse)
    .map((v) => v.text)
    .join(" ");
}

/** Everything the engine needs about one passage in one edition. */
export interface PassageMaterial {
  passage: Passage;
  passagePath: PassagePath;
  contentVersionRef: string;
  edition: string;
  locale: string;
  text: string;
  chunks: string[];
  rules: ScoringRules;
  nearMisses: NearMiss[];
}

export function passageMaterial(bundle: ContentBundle, passageSlug: string, edition: string): PassageMaterial {
  const passage = bundle.passages.find((p) => p.slug === passageSlug);
  if (!passage) throw new Error(`unknown passage ${passageSlug}`);
  const editionInfo = bundle.editions.find((e) => e.id === edition);
  const rules = bundle.scoring.find((s) => s.edition === edition);
  if (!editionInfo || !rules) throw new Error(`edition ${edition} is not in the bundle`);
  const text = passageText(bundle, passage, edition);
  if (!text) throw new Error(`no verse text for ${passageSlug} in ${edition}`);
  return {
    passage,
    passagePath: passage.path,
    contentVersionRef: bundle.unit.contentVersionRef,
    edition,
    locale: editionInfo.locale,
    text,
    chunks: [...(passage.chunks[edition] ?? [text])],
    rules,
    nearMisses: [...(passage.nearMisses[edition] ?? [])],
  };
}

// ---------------------------------------------------------------------------
// Seeded randomness

/** A stable 32-bit hash of a string (FNV-1a). */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small deterministic generator, 0 <= x < 1. */
export function seededRandom(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Exercise types

export const EXERCISE_KINDS = ["read_aloud", "chunk_reveal", "arrange_phrases", "missing_words", "first_letters", "recall"] as const;
export type ExerciseKind = (typeof EXERCISE_KINDS)[number];
export type LessonStage = "discover" | "learn" | "reconstruct" | "recall";

interface ExerciseBase {
  /** Stable within a lesson: `<passage slug>/<position>-<kind>`. */
  id: string;
  kind: ExerciseKind;
  stage: LessonStage;
  passagePath: PassagePath;
  edition: string;
  ref: PassageRef;
}

/** Read the passage (aloud or silently). Practice, never scored. Context and explanations come from the bundle. */
export interface ReadAloudExercise extends ExerciseBase {
  kind: "read_aloud";
  text: string;
}

/** Learn it chunk by chunk: show a chunk, then say or type it back. Scored in practice mode. */
export interface ChunkRevealExercise extends ExerciseBase {
  kind: "chunk_reveal";
  chunks: string[];
}

export interface Tile {
  id: string;
  text: string;
}

/** Put the phrases in order. `tiles` are shuffled; `answer` is the tile ids in passage order. */
export interface ArrangePhrasesExercise extends ExerciseBase {
  kind: "arrange_phrases";
  tiles: Tile[];
  answer: string[];
}

export type MissingWordSegment =
  | { kind: "text"; text: string }
  | { kind: "blank"; blankId: string; answer: string; options: string[] };

/**
 * Fill the blanks. `segments` rebuild the passage text when every blank holds its answer.
 * `input: "choice"` shows `options` (the answer and words from the unit's other verses);
 * `"typed"` hides them.
 */
export interface MissingWordsExercise extends ExerciseBase {
  kind: "missing_words";
  level: 1 | 2;
  input: "choice" | "typed";
  segments: MissingWordSegment[];
}

/** Recite with the first letter of each word as a cue (a hint: scored in practice mode). */
export interface FirstLettersExercise extends ExerciseBase {
  kind: "first_letters";
  /** One cue per word of the passage text: its first letter plus any punctuation, e.g. "w," */
  cues: string[];
  expectedText: string;
  mode: RecitalMode;
}

/** Recite from memory with the text hidden. The only unaided step. */
export interface RecallExercise extends ExerciseBase {
  kind: "recall";
  expectedText: string;
  mode: RecitalMode;
}

export type Exercise =
  | ReadAloudExercise
  | ChunkRevealExercise
  | ArrangePhrasesExercise
  | MissingWordsExercise
  | FirstLettersExercise
  | RecallExercise;

// ---------------------------------------------------------------------------
// Generators

const MAX_TILES = 8;
const MIN_TILES = 3;

/** Splits a phrase into pieces of about `size` words, never one-word pieces at the end. */
function splitWords(phrase: string, parts: number): string[] {
  const words = phrase.split(/\s+/).filter(Boolean);
  if (parts <= 1 || words.length < 2) return [phrase];
  const size = Math.ceil(words.length / parts);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(" "));
  if (out.length > 1 && out[out.length - 1].split(" ").length === 1) {
    const last = out.pop() as string;
    out[out.length - 1] += ` ${last}`;
  }
  return out;
}

/**
 * Phrases for arranging: the content's chunks, split further when there are fewer than three
 * (1 John 4:19 has two), merged pairwise when there are more than eight.
 */
export function arrangementPhrases(chunks: readonly string[]): string[] {
  let phrases = [...chunks];
  if (phrases.length < MIN_TILES) {
    const words = phrases.join(" ").split(/\s+/).length;
    const target = Math.min(MIN_TILES + 1, Math.max(MIN_TILES, Math.floor(words / 2)));
    phrases = phrases.flatMap((c) => splitWords(c, Math.ceil(target / phrases.length)));
  }
  while (phrases.length > MAX_TILES) {
    const merged: string[] = [];
    for (let i = 0; i < phrases.length; i += 2) merged.push(phrases.slice(i, i + 2).join(" "));
    phrases = merged;
  }
  return phrases;
}

function base(m: PassageMaterial, position: number, kind: ExerciseKind, stage: LessonStage) {
  return { id: `${m.passage.slug}/${position}-${kind}`, kind, stage, passagePath: m.passagePath, edition: m.edition, ref: m.passage.ref };
}

export function readAloud(m: PassageMaterial, position: number): ReadAloudExercise {
  return { ...base(m, position, "read_aloud", "discover"), kind: "read_aloud", text: m.text };
}

export function chunkReveal(m: PassageMaterial, position: number): ChunkRevealExercise {
  return { ...base(m, position, "chunk_reveal", "learn"), kind: "chunk_reveal", chunks: [...m.chunks] };
}

export function arrangePhrases(m: PassageMaterial, position: number, seed: string): ArrangePhrasesExercise {
  const phrases = arrangementPhrases(m.chunks);
  const tiles = phrases.map((text, i) => ({ id: `t${i}`, text }));
  const rand = seededRandom(`${seed}|arrange|${position}`);
  let shuffled = shuffle(tiles, rand);
  // Never hand out the answer: rotate if the shuffle landed in order.
  if (shuffled.every((t, i) => t.id === tiles[i].id)) shuffled = [...shuffled.slice(1), shuffled[0]];
  return {
    ...base(m, position, "arrange_phrases", "reconstruct"),
    kind: "arrange_phrases",
    tiles: shuffled,
    answer: tiles.map((t) => t.id),
  };
}

/** Share of the passage's eligible words blanked, by level. */
const BLANK_RATIO: Record<1 | 2, number> = { 1: 0.2, 2: 0.45 };
const OPTIONS_PER_BLANK = 4;

/** The word without surrounding punctuation or quote marks, as typed or shown in an option. */
function bareWord(word: string): string {
  return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * Missing words. Blanks go on words of three or more letters (content words, in practice), spread
 * across the passage. Options are the answer plus words from the unit's other passages (or this
 * one) that aren't equivalent to it.
 */
export function missingWords(
  m: PassageMaterial,
  position: number,
  seed: string,
  level: 1 | 2,
  input: "choice" | "typed",
  unitWords: readonly string[],
): MissingWordsExercise {
  const rand = seededRandom(`${seed}|missing|${level}|${position}`);
  const words = m.text.split(" ");
  const table = equivalenceTable(m.rules, m.locale);
  const key = (w: string) => tokenize(w, m.rules, m.locale, table).map((t) => t.text).join(" ");
  const eligible = words.map((w, i) => ({ w, i })).filter(({ w }) => bareWord(w).length >= 3);
  const count = Math.max(1, Math.round(eligible.length * BLANK_RATIO[level] * (0.8 + m.passage.difficulty * 0.05)));
  // Spread blanks: split the eligible words into `count` runs and take one from each.
  const chosen = new Set<number>();
  for (let k = 0; k < count && k < eligible.length; k++) {
    const start = Math.floor((k * eligible.length) / count);
    const end = Math.max(start + 1, Math.floor(((k + 1) * eligible.length) / count));
    chosen.add(eligible[start + Math.floor(rand() * (end - start))].i);
  }
  const pool: string[] = [];
  const poolKeys = new Set<string>();
  for (const w of [...unitWords, ...words].map(bareWord)) {
    const k = key(w);
    if (w.length >= 3 && k && !poolKeys.has(k)) {
      poolKeys.add(k);
      pool.push(w);
    }
  }

  // Text segments keep their exact spacing and punctuation, so text + answers === the passage text.
  const segments: MissingWordSegment[] = [];
  let pending = "";
  words.forEach((w, i) => {
    const space = i > 0 ? " " : "";
    if (!chosen.has(i)) {
      pending += space + w;
      return;
    }
    const answer = bareWord(w);
    const at = w.indexOf(answer);
    pending += space + w.slice(0, at);
    if (pending) segments.push({ kind: "text", text: pending });
    const answerKey = key(answer);
    const distractors = shuffle(
      pool.filter((p) => key(p) !== answerKey && !isNearSpelling(key(p), answerKey)),
      rand,
    )
      .sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length))
      .slice(0, OPTIONS_PER_BLANK - 1);
    segments.push({ kind: "blank", blankId: `b${i}`, answer, options: shuffle([answer, ...distractors], rand) });
    pending = w.slice(at + answer.length);
  });
  if (pending) segments.push({ kind: "text", text: pending });
  return { ...base(m, position, "missing_words", "reconstruct"), kind: "missing_words", level, input, segments };
}

/** "For" -> "F", "world," -> "w,", "“Yes," -> "“Y,". Keeps the case and punctuation as written. */
export function firstLetterCue(word: string): string {
  const match = word.match(/[\p{L}\p{N}]/u);
  if (!match || match.index === undefined) return word;
  const lead = word.slice(0, match.index);
  const trail = word.slice(match.index).replace(/^[\p{L}\p{N}'’-]+/u, "");
  return `${lead}${match[0]}${trail}`;
}

export function firstLetters(m: PassageMaterial, position: number): FirstLettersExercise {
  return {
    ...base(m, position, "first_letters", "recall"),
    kind: "first_letters",
    cues: m.text.split(/\s+/).filter(Boolean).map(firstLetterCue),
    expectedText: m.text,
    mode: "practice",
  };
}

export function recall(m: PassageMaterial, position: number, mode: RecitalMode): RecallExercise {
  return { ...base(m, position, "recall", "recall"), kind: "recall", expectedText: m.text, mode };
}

/** Words of every passage in the bundle (one edition), for wrong options. Scripture text only. */
export function unitWords(bundle: ContentBundle, edition: string): string[] {
  return bundle.passages.flatMap((p) => passageText(bundle, p, edition).split(/\s+/));
}

// ---------------------------------------------------------------------------
// Lessons and reviews

export interface LessonPlan {
  passagePath: PassagePath;
  contentVersionRef: string;
  edition: string;
  seed: string;
  exercises: Exercise[];
}

export interface LessonOptions {
  edition: string;
  /** Any stable string: the activity session id is a good one. Same seed, same lesson. */
  seed: string;
  /** Typed blanks instead of choices in the harder missing-words step (accessibility, D-009 input alternatives). */
  prefersTyping?: boolean;
  /**
   * A brief lesson (onboarding's first lesson, playbook "a brief foundational exercise"): read,
   * arrange, one easy missing-words step, then the unaided recall. Still a whole lesson: every
   * stage once, and it settles the same way.
   */
  brief?: boolean;
}

/**
 * A first lesson on a passage: discover -> learn -> reconstruct -> recall, ending in one unaided
 * recall. Harder passages (difficulty 4-5) get a second, harder missing-words step. `brief`
 * keeps one step per stage.
 */
export function buildLesson(bundle: ContentBundle, passageSlug: string, opts: LessonOptions): LessonPlan {
  const m = passageMaterial(bundle, passageSlug, opts.edition);
  const words = unitWords(bundle, opts.edition);
  const exercises: Exercise[] = [];
  const add = (make: (position: number) => Exercise) => exercises.push(make(exercises.length + 1));
  add((p) => readAloud(m, p));
  if (opts.brief) {
    add((p) => arrangePhrases(m, p, opts.seed));
    add((p) => missingWords(m, p, opts.seed, 1, "choice", words));
    add((p) => recall(m, p, "lesson_recall"));
    return { passagePath: m.passagePath, contentVersionRef: m.contentVersionRef, edition: opts.edition, seed: opts.seed, exercises };
  }
  add((p) => chunkReveal(m, p));
  add((p) => arrangePhrases(m, p, opts.seed));
  add((p) => missingWords(m, p, opts.seed, 1, "choice", words));
  add((p) => missingWords(m, p, opts.seed, 2, opts.prefersTyping ? "typed" : "choice", words));
  if (m.passage.difficulty >= 4) add((p) => missingWords(m, p, opts.seed, 2, "typed", words));
  add((p) => firstLetters(m, p));
  add((p) => recall(m, p, "lesson_recall"));
  return { passagePath: m.passagePath, contentVersionRef: m.contentVersionRef, edition: opts.edition, seed: opts.seed, exercises };
}

/** What the scheduler knows when a review is built (scheduler.ts `passageStatus`). */
export interface ReviewContext {
  status: "new" | "learning" | "practicing" | "memorized" | "retained";
  /** Band of the last unaided recall, if any. */
  lastBand: "strong" | "practice" | "relearn" | "nothing_heard" | null;
}

/**
 * A review: as short as the learner's state allows. Memorized and strong: one recall. Practicing,
 * or a "practice" band last time: first letters, then recall. Relearning: missing words, first
 * letters, recall.
 */
export function buildReview(bundle: ContentBundle, passageSlug: string, ctx: ReviewContext, opts: LessonOptions): LessonPlan {
  const m = passageMaterial(bundle, passageSlug, opts.edition);
  const exercises: Exercise[] = [];
  const add = (make: (position: number) => Exercise) => exercises.push(make(exercises.length + 1));
  const relearn = ctx.lastBand === "relearn" || ctx.lastBand === "nothing_heard" || ctx.status === "new" || ctx.status === "learning";
  const warmUp = relearn || ctx.lastBand === "practice" || ctx.status === "practicing";
  if (relearn) add((p) => missingWords(m, p, opts.seed, 2, opts.prefersTyping ? "typed" : "choice", unitWords(bundle, opts.edition)));
  if (warmUp) add((p) => firstLetters(m, p));
  add((p) => recall(m, p, "review"));
  return { passagePath: m.passagePath, contentVersionRef: m.contentVersionRef, edition: opts.edition, seed: opts.seed, exercises };
}

// ---------------------------------------------------------------------------
// Grading

export interface ArrangeGrade {
  correct: boolean;
  /** Index of the first tile out of place, or null when all are right. */
  firstWrong: number | null;
}

/** Tiles whose text normalizes the same are interchangeable ("nor life," twice would be). */
export function gradeArrange(ex: ArrangePhrasesExercise, order: readonly string[]): ArrangeGrade {
  const textOf = new Map(ex.tiles.map((t) => [t.id, t.text]));
  const norm = (id: string | undefined) => (id === undefined ? "" : (textOf.get(id) ?? "").toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ""));
  for (let i = 0; i < ex.answer.length; i++) {
    if (norm(order[i]) !== norm(ex.answer[i])) return { correct: false, firstWrong: i };
  }
  return { correct: order.length === ex.answer.length, firstWrong: order.length === ex.answer.length ? null : ex.answer.length };
}

export type BlankGrade = { blankId: string; correct: boolean; close: boolean };

/**
 * Grades blanks. A typed answer equal after normalization and equivalences is correct; one with a
 * near spelling ("faithfullness") is correct and flagged `close`, so the UI can show the spelling.
 */
export function gradeMissingWords(
  ex: MissingWordsExercise,
  answers: Readonly<Record<string, string>>,
  rules: ScoringRules,
  locale: string,
): { correct: boolean; blanks: BlankGrade[] } {
  const table = equivalenceTable(rules, locale);
  const key = (w: string) => tokenize(w, rules, locale, table).map((t) => t.text).join(" ");
  const blanks = ex.segments
    .filter((s): s is Extract<MissingWordSegment, { kind: "blank" }> => s.kind === "blank")
    .map((s) => {
      const given = key(answers[s.blankId] ?? "");
      const expected = key(s.answer);
      const exact = given === expected && given !== "";
      const close = !exact && ex.input === "typed" && isNearSpelling(given, expected);
      return { blankId: s.blankId, correct: exact || close, close };
    });
  return { correct: blanks.every((b) => b.correct), blanks };
}

/** Scores a spoken or typed attempt at a chunk, first-letters or recall exercise. */
export function gradeRecital(
  m: Pick<PassageMaterial, "rules" | "locale" | "nearMisses">,
  expectedText: string,
  attempt: string,
  mode: RecitalMode,
  method: RecitalMethod,
): RecitalScore {
  return scoreRecital(expectedText, attempt, { mode, method, rules: m.rules, locale: m.locale, nearMisses: m.nearMisses });
}

// ---------------------------------------------------------------------------
// Summaries for settlement

export interface ExerciseResult {
  exerciseId: string;
  kind: ExerciseKind;
  completed: boolean;
  hintsUsed: number;
  /** Recital score for chunk, first-letters and recall steps; null for the rest. */
  score: number | null;
  passed: boolean;
}

/** The `LessonRequest` fields the lesson decides (reward settlement contract). */
export interface LessonSummary {
  completed: boolean;
  exercisesCompleted: number;
  exercisesTotal: number;
  hintsUsed: number;
  /** Best unaided recall score, or null when no unaided recall was done without hints. */
  unaidedRecallScore: number | null;
  unaidedRecallPassed: boolean;
}

export function summarizeLesson(plan: LessonPlan, results: readonly ExerciseResult[]): LessonSummary {
  const byId = new Map(results.map((r) => [r.exerciseId, r]));
  const done = plan.exercises.filter((e) => byId.get(e.id)?.completed);
  const unaided = plan.exercises
    .filter((e) => e.kind === "recall")
    .map((e) => byId.get(e.id))
    .filter((r): r is ExerciseResult => !!r && r.completed && r.hintsUsed === 0 && r.score !== null);
  const best = unaided.reduce<ExerciseResult | null>((b, r) => (!b || (r.score ?? 0) > (b.score ?? 0) ? r : b), null);
  return {
    completed: done.length === plan.exercises.length,
    exercisesCompleted: done.length,
    exercisesTotal: plan.exercises.length,
    hintsUsed: results.reduce((sum, r) => sum + r.hintsUsed, 0),
    unaidedRecallScore: best?.score ?? null,
    unaidedRecallPassed: best?.passed ?? false,
  };
}

/** The `ReviewRequest` fields the review decides. `wasScheduled` comes from the scheduler. */
export interface ReviewSummary {
  completed: boolean;
  recallScore: number | null;
  passed: boolean;
  hintsUsed: number;
}

export function summarizeReview(plan: LessonPlan, results: readonly ExerciseResult[]): ReviewSummary {
  const lesson = summarizeLesson(plan, results);
  return {
    completed: lesson.completed,
    recallScore: lesson.unaidedRecallScore,
    passed: lesson.unaidedRecallPassed,
    hintsUsed: lesson.hintsUsed,
  };
}
