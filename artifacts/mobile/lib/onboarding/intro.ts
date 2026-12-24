/**
 * Onboarding V2, from the welcome to the daily rhythm (Figma 01 to 04, P3 to P8). Pure; tested in
 * intro.test.mjs. The screens are in features/onboarding/intro.
 *
 * - The answers stay on the device and only choose wording (D-032): never content access,
 *   difficulty, rewards or analytics. The weekly goal is the one answer the server gets.
 * - Every verse shown is a passage of the seeded content, looked up by its slug (D-008).
 */
import type { ContentBundle } from "../contracts/content-schema.ts";
import { WEEKLY_VERSE_GOALS, type WeeklyVerseGoal } from "../contracts/reward-settlement.ts";
import { passageMaterial, passageText } from "../learn/exercises.ts";

export const INTRO_STEPS = [
  "welcome", "guide", "prepare",
  "routine", "feeling", "frequency",
  "growth", "needs", "obstacles", "focus",
  "verses", "recall", "challenge", "win",
  "notAlone", "heart", "moments", "method",
  "goal", "projection", "rhythm",
] as const;
export type IntroStep = (typeof INTRO_STEPS)[number];

/** `alone`: an answer that can't be combined with the others. */
interface Question {
  choices: readonly string[];
  multiple: boolean;
  alone?: string;
}

export const QUESTIONS = {
  routine: { multiple: true, alone: "none", choices: ["phone", "snooze", "pray", "read", "rush", "none"] },
  feeling: { multiple: false, choices: ["tired", "anxious", "motions", "calm", "excited"] },
  frequency: { multiple: false, choices: ["daily", "often", "sometimes", "rarely", "never"] },
  growth: { multiple: true, choices: ["closer", "know", "faith", "discipline", "peace", "living"] },
  needs: { multiple: true, choices: ["stress", "fear", "temptation", "identity", "purpose", "trust", "wisdom"] },
  obstacles: { multiple: true, alone: "nothing", choices: ["busy", "consistency", "distractions", "forget", "start", "motivation", "nothing"] },
  verses: { multiple: false, choices: ["none", "few", "some", "many", "most", "unsure"] },
  recall: { multiple: false, choices: ["instant", "effort", "parts", "lookUp", "struggle"] },
  /** Asked before the first confession (P10.01). */
  thoughts: { multiple: true, alone: "none", choices: ["notEnough", "future", "overwhelmed", "fear", "alone", "doubt", "none"] },
} as const satisfies Record<string, Question>;
export type QuestionId = keyof typeof QUESTIONS;

export type IntroAnswers = Partial<Record<QuestionId, string[]>> & {
  goal?: WeeklyVerseGoal;
  /** The puzzle was solved; it stays solved on Back. */
  challenged?: boolean;
};

export interface IntroState {
  step: IntroStep;
  answers: IntroAnswers;
}

export function isQuestion(step: IntroStep): step is IntroStep & QuestionId {
  return Object.hasOwn(QUESTIONS, step);
}

export function toggleAnswer(id: QuestionId, selected: readonly string[], choice: string): string[] {
  const { multiple, alone } = QUESTIONS[id] as Question;
  if (!multiple) return [choice];
  if (selected.includes(choice)) return selected.filter((c) => c !== choice);
  if (choice === alone) return [choice];
  return [...selected.filter((c) => c !== alone), choice];
}

/** Restores a saved intro, keeping only known answers. Nothing typed is ever stored here. */
export function resumeIntro(raw: unknown, fallback: IntroStep = "welcome"): IntroState {
  const value = (raw && typeof raw === "object" ? raw : {}) as { step?: unknown; answers?: unknown };
  const saved = (value.answers && typeof value.answers === "object" ? value.answers : {}) as Record<string, unknown>;
  const answers: IntroAnswers = {};
  for (const id of Object.keys(QUESTIONS) as QuestionId[]) {
    const { choices, multiple } = QUESTIONS[id] as Question;
    const list = saved[id];
    const known = Array.isArray(list) ? choices.filter((c) => list.includes(c)) : [];
    if (known.length) answers[id] = multiple ? known : known.slice(0, 1);
  }
  const goal = WEEKLY_VERSE_GOALS.find((g) => g === saved.goal);
  if (goal) answers.goal = goal;
  if (saved.challenged === true) answers.challenged = true;
  return { step: INTRO_STEPS.find((s) => s === value.step) ?? fallback, answers };
}

export function nextIntroStep(step: IntroStep): IntroStep | null {
  return INTRO_STEPS[INTRO_STEPS.indexOf(step) + 1] ?? null;
}

export function previousIntroStep(step: IntroStep): IntroStep | null {
  return INTRO_STEPS[INTRO_STEPS.indexOf(step) - 1] ?? null;
}

/** Screens after the intro: practice, alarm, commitment and account (journey.ts AFTER_INTRO). */
export const STEPS_AFTER = 16;

/** One bar for the whole of onboarding, 0 to 1. Null before the first question, where there is none. */
export function introProgress(step: IntroStep): number | null {
  const first = INTRO_STEPS.indexOf("routine");
  const at = INTRO_STEPS.indexOf(step) - first;
  return at < 0 ? null : (at + 1) / (INTRO_STEPS.length - first + STEPS_AFTER);
}

// ── Wording chosen from the answers ─────────────────────────────────────────

/** The first chosen answer, in the order the screen lists them. */
function first<Id extends QuestionId>(id: Id, answers: IntroAnswers): (typeof QUESTIONS)[Id]["choices"][number] | null {
  return QUESTIONS[id].choices.find((c) => answers[id]?.includes(c)) ?? null;
}

export function personalFocus(answers: IntroAnswers) {
  const growth = first("growth", answers);
  const need = first("needs", answers);
  const message =
    growth === "closer" ? "closer"
    : growth === "know" || answers.obstacles?.includes("forget") ? "remember"
    : growth === "peace" || need === "stress" || need === "fear" ? "peace"
    : growth === "discipline" || answers.obstacles?.includes("consistency") ? "consistency"
    : "moments";
  return { growth, need, message } as const;
}

export function winMessage(answers: IntroAnswers) {
  const verses = first("verses", answers);
  const recall = first("recall", answers);
  if (verses === null || verses === "none" || verses === "few" || verses === "unsure") return "beginner";
  if (recall === "lookUp" || recall === "struggle") return "ready";
  return verses === "some" ? "growing" : "experienced";
}

/** A suggestion, never a default: 1 to begin, 3 with some experience, 5 for people who know many verses. */
export function suggestedGoal(answers: IntroAnswers): WeeklyVerseGoal {
  const verses = first("verses", answers);
  if (verses === "most") return 5;
  return verses === "some" || verses === "many" ? 3 : 1;
}

/** Passages at 4, 13, 26 and 52 weeks if every weekly goal is met. */
export const PROJECTION_WEEKS = [4, 13, 26, 52] as const;
export function projection(goal: WeeklyVerseGoal): number[] {
  return PROJECTION_WEEKS.map((weeks) => weeks * goal);
}

/** The thought set beside the verse (P10.02): the first one chosen, or null for a general one. */
export function heldThought(answers: IntroAnswers) {
  const thought = first("thoughts", answers);
  return thought === "none" ? null : thought;
}

// ── Scripture, from the seeded unit only ────────────────────────────────────

/** "From the page to your heart". */
export const HEART_PASSAGE = "rom-5-8";

const NEED_PASSAGE: Readonly<Record<(typeof QUESTIONS)["needs"]["choices"][number], string>> = {
  stress: "lam-3-22-23",
  fear: "rom-8-38-39",
  temptation: "rom-8-38-39",
  identity: "jer-31-3",
  purpose: "jer-31-3",
  trust: "rom-8-38-39",
  wisdom: "lam-3-22-23",
};
/** The passage for the first need chosen, or a word of comfort for any day. */
export function momentPassage(answers: IntroAnswers): string {
  const need = first("needs", answers);
  return need ? NEED_PASSAGE[need] : "lam-3-22-23";
}

/** The puzzle: one word of a short verse, and three words from other passages that can't fit. */
const CHALLENGE = { slug: "1jn-4-19", answer: "first", others: ["great", "new", "old"] } as const;

export interface Challenge {
  slug: string;
  before: string;
  after: string;
  answer: string;
  options: string[];
}

/** Null if the content no longer has the verse or one of the words: the step is then passed over. */
export function buildChallenge(bundle: ContentBundle, edition: string): Challenge | null {
  const passage = bundle.passages.find((p) => p.slug === CHALLENGE.slug);
  if (!passage) return null;
  const text = passageMaterial(bundle, passage.slug, edition).text;
  const parts = text.split(new RegExp(`\\b${CHALLENGE.answer}\\b`));
  const unit = bundle.passages.map((p) => passageText(bundle, p, edition)).join(" ").toLowerCase();
  if (parts.length !== 2 || !CHALLENGE.others.every((w) => new RegExp(`\\b${w}\\b`).test(unit))) return null;
  const [a, b, c] = CHALLENGE.others;
  return { slug: passage.slug, before: parts[0], after: parts[1], answer: CHALLENGE.answer, options: [a, CHALLENGE.answer, b, c] };
}
