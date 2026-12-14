/**
 * Recital scoring (BW-G2-05): word-order-aware, tolerant of transcription noise, per-mode pass
 * rules, and the offline fallback plan. Replaced the legacy bag-of-words matcher with its single
 * 0.70 threshold (utils/verseMatch.ts, removed in BW-G2-08).
 *
 * How a score is made:
 * 1. Both texts are tokenized with the edition's scoring rules (normalize.ts): normalization,
 *    equivalences ("don't" = "do not"), spelled-out numbers.
 * 2. Hesitations ("um") are dropped from the transcript, and wordings from the passage's
 *    `nearMisses` ("only begotten son") are mapped onto the expected words and flagged.
 * 3. The transcript is aligned to the passage in order (edit distance over words). Words the user
 *    says before or after the passage ("John three sixteen ... amen") are free; words skipped,
 *    swapped or added inside it cost. So the same words in the wrong order score low.
 * 4. Each expected word gets a status and a credit; the score is the credit over the number of
 *    expected words, with half a word added to the denominator for each extra word inside.
 *
 * Scoring always runs on the device. Only transcription needs the network (the `transcribe` Edge
 * Function). When it can't be reached, `planRecitalInput` falls back to typed recall, scored by the
 * same function and reported with `scoredOffline: true`.
 *
 * No transcript or audio ever leaves this module in a result meant for the server: evidence is
 * scores only (reward settlement contract, rule 7).
 */
import type { NearMiss, ScoringRules } from "../contracts/content-schema.ts";
import type { AlarmOutcome, RecitalEvidence } from "../contracts/reward-settlement.ts";
import {
  FILLER_WORDS,
  SCORING_VERSION,
  equivalenceTable,
  homophoneIndex,
  isNearSpelling,
  languageOf,
  tokenize,
  type Token,
} from "./normalize.ts";

export { SCORING_VERSION };

/** How the words reached the scorer. */
export type RecitalMethod = "speech" | "typed";

/**
 * What the recital is for. Each mode has its own pass mark:
 * - `alarm_memory`: unaided recital on a ringing alarm (rewarded, never enforced, D-003)
 * - `lesson_recall`: the unaided recall step at the end of a lesson
 * - `review`: a scheduled or extra review
 * - `practice`: hinted or guided practice (first letters, a chunk); never mastery evidence
 */
export const RECITAL_MODES = ["alarm_memory", "lesson_recall", "review", "practice"] as const;
export type RecitalMode = (typeof RECITAL_MODES)[number];

export interface PassRule {
  /** Score needed to pass, 0..1, before the short-passage allowance. */
  passMark: number;
  /** Credit for a known other-translation wording (`nearMisses`): full in early practice, half later. */
  nearMissCredit: number;
  /** Counts as unaided recall evidence for the scheduler and mastery. */
  unaided: boolean;
}

/** Provisional, from the playbook's accuracy bands (≥90% successful); tune with real recitals. */
export const PASS_RULES: Readonly<Record<RecitalMode, PassRule>> = {
  alarm_memory: { passMark: 0.85, nearMissCredit: 0.5, unaided: true },
  lesson_recall: { passMark: 0.9, nearMissCredit: 1, unaided: true },
  review: { passMark: 0.9, nearMissCredit: 0.5, unaided: true },
  practice: { passMark: 0.7, nearMissCredit: 1, unaided: false },
};

/** Never lower a pass mark below this, however short the passage. */
export const MIN_PASS_MARK = 0.75;

/**
 * The pass mark for a mode and a passage length (in scoring tokens). Short passages allow one
 * slip: 1 John 4:19 has 8 words, and one miss out of 8 is 87.5%, which a 0.9 mark would fail.
 */
export function passMarkFor(mode: RecitalMode, expectedTokens: number): number {
  const base = PASS_RULES[mode].passMark;
  if (!PASS_RULES[mode].unaided || expectedTokens < 2) return base;
  const oneSlip = (expectedTokens - 1) / expectedTokens;
  return round3(Math.max(MIN_PASS_MARK, Math.min(base, oneSlip)));
}

/** The playbook's accuracy bands: ≥90% strong, 70–89% practice recommended, <70% guided relearning. */
export type ScoreBand = "strong" | "practice" | "relearn" | "nothing_heard";

export function bandFor(score: number | null): ScoreBand {
  if (score === null) return "nothing_heard";
  if (score >= 0.9) return "strong";
  if (score >= 0.7) return "practice";
  return "relearn";
}

/**
 * Per expected word: `correct` (exact, an equivalence, a homophone in speech, or a split or
 * joined compound), `near_miss` (another translation's wording), `close` (a near spelling),
 * `wrong` (a different word in its place) or `missed` (left out).
 */
export type WordStatus = "correct" | "near_miss" | "close" | "wrong" | "missed";

const STATUS_RANK: Record<WordStatus, number> = { correct: 0, near_miss: 1, close: 2, wrong: 3, missed: 4 };
const CLOSE_CREDIT = 0.75;
/** Each extra word inside the recital adds this much to the denominator. */
const INSERTION_WEIGHT = 0.5;

export interface WordResult {
  /** Index of the whitespace-separated word in the passage text, for highlighting it as written. */
  index: number;
  /** The word as written, punctuation included. */
  text: string;
  status: WordStatus;
}

export interface RecitalScore {
  scoringVersion: string;
  mode: RecitalMode;
  method: RecitalMethod;
  /** 0..1, 3 decimals. Null when nothing was heard. */
  score: number | null;
  passMark: number;
  passed: boolean;
  band: ScoreBand;
  /** False when the transcript had no words (silence, only "um", a recognizer failure). */
  heard: boolean;
  /** One entry per word of the passage text, in order. */
  words: WordResult[];
  expectedTokens: number;
  /** Extra words said inside the passage (outside words before and after are free). */
  extraWords: number;
  counts: Record<WordStatus, number>;
}

export interface ScoreOptions {
  mode: RecitalMode;
  method: RecitalMethod;
  rules: ScoringRules;
  /** The edition's locale (`en`). Picks fillers, homophones and built-in contractions. */
  locale: string;
  /** The passage's near-misses for this edition. */
  nearMisses?: readonly NearMiss[];
}

interface SpokenToken extends Token {
  nearMiss: boolean;
}

/** Replaces accepted near-miss wordings in the transcript with the expected wording, flagged. */
function applyNearMisses(spoken: Token[], nearMisses: readonly NearMiss[], opts: ScoreOptions): SpokenToken[] {
  const table = equivalenceTable(opts.rules, opts.locale);
  const variants = nearMisses.flatMap((nm) => {
    const expected = tokenize(nm.expected, opts.rules, opts.locale, table).map((t) => t.text);
    return nm.accepted.map((a) => ({ from: tokenize(a, opts.rules, opts.locale, table).map((t) => t.text), to: expected }));
  });
  variants.sort((a, b) => b.from.length - a.from.length);
  const out: SpokenToken[] = [];
  let i = 0;
  while (i < spoken.length) {
    const hit = variants.find((v) => v.from.length > 0 && v.from.every((w, k) => spoken[i + k]?.text === w));
    if (hit) {
      const first = spoken[i].firstWord;
      const last = spoken[i + hit.from.length - 1].lastWord;
      for (const text of hit.to) out.push({ text, firstWord: first, lastWord: last, nearMiss: true });
      i += hit.from.length;
    } else {
      out.push({ ...spoken[i], nearMiss: false });
      i += 1;
    }
  }
  return out;
}

type Step =
  | { kind: "pair"; e: number; s: number; status: WordStatus }
  | { kind: "missed"; e: number }
  | { kind: "insert"; s: number }
  | { kind: "split"; e: number } // two spoken tokens make one expected token
  | { kind: "join"; e: number }; // one spoken token makes two expected tokens

const COST: Record<WordStatus, number> = { correct: 0, near_miss: 0, close: 0.4, wrong: 1, missed: 1 };

/**
 * Semi-global alignment of spoken tokens to expected tokens: the expected passage must be covered
 * in order; spoken words before its start and after its end cost nothing.
 */
function align(expected: readonly Token[], spoken: readonly SpokenToken[], opts: ScoreOptions): Step[] {
  const n = expected.length;
  const m = spoken.length;
  const homophones = homophoneIndex(opts.locale);
  const pairStatus = (e: Token, s: SpokenToken): WordStatus => {
    if (e.text === s.text) return s.nearMiss ? "near_miss" : "correct";
    const he = homophones.get(e.text);
    if (he !== undefined && he === homophones.get(s.text)) return opts.method === "speech" ? "correct" : "close";
    return isNearSpelling(e.text, s.text) ? "close" : "wrong";
  };
  const INF = Number.POSITIVE_INFINITY;
  const D: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(INF));
  const back: (Step | null)[][] = Array.from({ length: n + 1 }, () => new Array<Step | null>(m + 1).fill(null));
  for (let j = 0; j <= m; j++) D[0][j] = 0; // free spoken prefix
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      let best = D[i - 1][j] + COST.missed;
      let step: Step = { kind: "missed", e: i - 1 };
      if (j >= 1) {
        const status = pairStatus(expected[i - 1], spoken[j - 1]);
        const c = D[i - 1][j - 1] + COST[status];
        if (c < best) [best, step] = [c, { kind: "pair", e: i - 1, s: j - 1, status }];
        const ins = D[i][j - 1] + 1;
        if (ins < best) [best, step] = [ins, { kind: "insert", s: j - 1 }];
      }
      if (j >= 2 && spoken[j - 2].text + spoken[j - 1].text === expected[i - 1].text) {
        const c = D[i - 1][j - 2];
        if (c < best) [best, step] = [c, { kind: "split", e: i - 1 }];
      }
      if (i >= 2 && j >= 1 && expected[i - 2].text + expected[i - 1].text === spoken[j - 1].text) {
        const c = D[i - 2][j - 1];
        if (c < best) [best, step] = [c, { kind: "join", e: i - 1 }];
      }
      D[i][j] = best;
      back[i][j] = step;
    }
  }
  let endJ = 0;
  for (let j = 1; j <= m; j++) if (D[n][j] < D[n][endJ]) endJ = j; // free spoken suffix
  const steps: Step[] = [];
  let i = n;
  let j = endJ;
  while (i > 0) {
    const step = back[i][j] as Step;
    steps.push(step);
    if (step.kind === "pair") [i, j] = [i - 1, j - 1];
    else if (step.kind === "missed") i -= 1;
    else if (step.kind === "insert") j -= 1;
    else if (step.kind === "split") [i, j] = [i - 1, j - 2];
    else {
      steps.push({ kind: "join", e: i - 2 });
      [i, j] = [i - 2, j - 1];
    }
  }
  return steps.reverse();
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** Scores a recital of `expectedText` (the passage text in the scoring edition). */
export function scoreRecital(expectedText: string, transcript: string, opts: ScoreOptions): RecitalScore {
  const table = equivalenceTable(opts.rules, opts.locale);
  const expected = tokenize(expectedText, opts.rules, opts.locale, table);
  const expectedSet = new Set(expected.map((t) => t.text));
  const fillers = new Set(FILLER_WORDS[languageOf(opts.locale)] ?? []);
  const spokenRaw = tokenize(transcript, opts.rules, opts.locale, table).filter(
    (t) => !fillers.has(t.text) || expectedSet.has(t.text),
  );
  const spoken = applyNearMisses(spokenRaw, opts.nearMisses ?? [], opts);
  const rule = PASS_RULES[opts.mode];
  const passMark = passMarkFor(opts.mode, expected.length);
  const displayWords = expectedText.split(/\s+/).filter(Boolean);
  const counts: Record<WordStatus, number> = { correct: 0, near_miss: 0, close: 0, wrong: 0, missed: 0 };

  if (spoken.length === 0 || expected.length === 0) {
    counts.missed = expected.length;
    return {
      scoringVersion: SCORING_VERSION,
      mode: opts.mode,
      method: opts.method,
      score: null,
      passMark,
      passed: false,
      band: "nothing_heard",
      heard: spoken.length > 0,
      words: displayWords.map((text, index) => ({ index, text, status: "missed" })),
      expectedTokens: expected.length,
      extraWords: 0,
      counts,
    };
  }

  const tokenStatus: WordStatus[] = new Array<WordStatus>(expected.length).fill("missed");
  let extraWords = 0;
  for (const step of align(expected, spoken, opts)) {
    if (step.kind === "pair") tokenStatus[step.e] = step.status;
    else if (step.kind === "split" || step.kind === "join") tokenStatus[step.e] = "correct";
    else if (step.kind === "insert") extraWords += 1;
  }
  const credit = tokenStatus.reduce((sum, status) => {
    counts[status] += 1;
    if (status === "correct") return sum + 1;
    if (status === "near_miss") return sum + rule.nearMissCredit;
    if (status === "close") return sum + CLOSE_CREDIT;
    return sum;
  }, 0);
  const score = round3(Math.min(1, credit / (expected.length + INSERTION_WEIGHT * extraWords)));

  const wordStatus: WordStatus[] = displayWords.map(() => "correct");
  expected.forEach((token, k) => {
    for (let w = token.firstWord; w <= token.lastWord; w++) {
      if (STATUS_RANK[tokenStatus[k]] > STATUS_RANK[wordStatus[w]]) wordStatus[w] = tokenStatus[k];
    }
  });

  return {
    scoringVersion: SCORING_VERSION,
    mode: opts.mode,
    method: opts.method,
    score,
    passMark,
    passed: score >= passMark,
    band: bandFor(score),
    heard: true,
    words: displayWords.map((text, index) => ({ index, text, status: wordStatus[index] })),
    expectedTokens: expected.length,
    extraWords,
    counts,
  };
}

// ---------------------------------------------------------------------------
// Offline fallback

/** Why a transcription attempt failed, as `hooks/useVoiceRecorder.ts` reports it, plus `offline`. */
export type TranscriptionFailure =
  | "offline"
  | "timeout"
  | "network"
  | "server"
  | "session"
  | "unauthorized"
  | "not_found"
  | "bad_audio"
  | "invalid_response"
  | "empty_transcript";

/** Failures worth one more spoken try: the network blinked or the user said nothing. */
const RETRY_SPEECH: ReadonlySet<TranscriptionFailure> = new Set(["timeout", "server", "bad_audio", "empty_transcript"]);
/**
 * Failures that mean the device is offline: the request never reached the server. The app has no
 * network-state module (a native change), so a failed request is how it learns it is offline.
 */
const OFFLINE: ReadonlySet<TranscriptionFailure> = new Set(["offline", "network"]);
/** Failures that mean the network path is out: no point asking for speech again. */
const NETWORK_DOWN: ReadonlySet<TranscriptionFailure> = new Set(["offline", "timeout", "network", "server", "session", "unauthorized", "not_found", "invalid_response"]);
/** At most this many spoken tries before typed recall is offered first. */
export const MAX_SPEECH_TRIES = 2;

export interface RecitalInputState {
  online: boolean;
  microphone: "granted" | "denied" | "undetermined";
  /** The user chose typing (accessibility setting or the "type instead" button). */
  prefersTyping: boolean;
  /** Failures so far in this recital, oldest first. */
  failures: readonly TranscriptionFailure[];
}

export interface RecitalInputPlan {
  /** What to offer first. */
  method: RecitalMethod;
  /**
   * Set on the evidence. True when the device fell back to typed recall because transcription
   * could not run (offline, server or session failure); false for speech, or typing by choice.
   */
  scoredOffline: boolean;
  /** Why this method was picked, for the UI copy (an i18n key suffix, never shown raw). */
  reason: "speech" | "prefers_typing" | "no_microphone" | "offline" | "session_unavailable" | "transcription_unavailable" | "retry_speech" | "too_many_tries";
  /** True when a spoken retry is still worth offering alongside the plan's method. */
  speechAvailable: boolean;
}

/**
 * Picks the input for the next recital try. The alarm never waits on this: safe stop is always
 * available outside the recital (D-003), and a failed plan never blocks it.
 */
export function planRecitalInput(state: RecitalInputState): RecitalInputPlan {
  const last = state.failures[state.failures.length - 1];
  const offline = !state.online || (last !== undefined && OFFLINE.has(last));
  const networkDown = offline || (last !== undefined && NETWORK_DOWN.has(last) && !RETRY_SPEECH.has(last));
  const speechTries = state.failures.length;
  const canSpeak = !offline && state.microphone !== "denied" && !networkDown;
  const speechAvailable = canSpeak && speechTries < MAX_SPEECH_TRIES;

  if (state.prefersTyping) return { method: "typed", scoredOffline: false, reason: "prefers_typing", speechAvailable };
  if (state.microphone === "denied") return { method: "typed", scoredOffline: false, reason: "no_microphone", speechAvailable: false };
  if (offline) return { method: "typed", scoredOffline: true, reason: "offline", speechAvailable: false };
  if (last === "session" || last === "unauthorized") {
    return { method: "typed", scoredOffline: true, reason: "session_unavailable", speechAvailable: false };
  }
  if (networkDown) return { method: "typed", scoredOffline: true, reason: "transcription_unavailable", speechAvailable: false };
  if (last !== undefined && speechTries < MAX_SPEECH_TRIES && RETRY_SPEECH.has(last)) {
    return { method: "speech", scoredOffline: false, reason: "retry_speech", speechAvailable: true };
  }
  if (speechTries >= MAX_SPEECH_TRIES) {
    const lostNetwork = state.failures.some((f) => f !== "bad_audio" && f !== "empty_transcript");
    return { method: "typed", scoredOffline: lostNetwork, reason: "too_many_tries", speechAvailable: false };
  }
  return { method: "speech", scoredOffline: false, reason: "speech", speechAvailable: true };
}

// ---------------------------------------------------------------------------
// Settlement evidence

/** `RecitalEvidence` for an alarm recital request. Scores only, no transcript (rule 7). */
export function recitalEvidence(
  result: RecitalScore | null,
  extra: { attempts: number; hintsUsed: number; scoredOffline: boolean },
): RecitalEvidence {
  if (!result) {
    return { method: "none", score: null, passMark: null, scoredOffline: extra.scoredOffline, attempts: extra.attempts, hintsUsed: extra.hintsUsed };
  }
  return {
    method: result.method,
    score: result.score,
    passMark: result.passMark,
    scoredOffline: extra.scoredOffline,
    attempts: extra.attempts,
    hintsUsed: extra.hintsUsed,
    scoringVersion: result.scoringVersion,
  };
}

/**
 * The alarm outcome for a memory-mode recital: passed or failed. A recital with nothing heard
 * isn't an attempt: the caller keeps the user on the recital or records the safe stop instead.
 */
export function alarmOutcomeFor(result: RecitalScore): Extract<AlarmOutcome, "recited_passed" | "recited_failed"> | null {
  if (result.score === null) return null;
  return result.passed ? "recited_passed" : "recited_failed";
}

/** Best of several tries: highest score, the pass decided by that try's own mark. */
export function bestAttempt(results: readonly RecitalScore[]): RecitalScore | null {
  return results.reduce<RecitalScore | null>((best, r) => {
    if (r.score === null) return best;
    if (!best || best.score === null || r.score > best.score) return r;
    return best;
  }, null);
}
