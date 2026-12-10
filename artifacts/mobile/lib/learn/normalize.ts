/**
 * Text normalization and tokenization for recital scoring and exercises (BW-G2-05).
 *
 * `normalizeText` is the content schema's NORMALIZATION_STEPS, applied in order, and matches
 * the reference `normalize()` in lib/contracts/content-schema.test.mjs on the fixture's cases.
 * `tokenize` goes one step further for matching only: it splits hyphens, drops stray symbols,
 * spells out small numbers and folds the edition's equivalences (plus a few built-in forms for
 * the edition's language) into one token, so "don't" and "do not" score as the same word.
 *
 * Pure functions, no React: the tests run them in Node.
 */
import type { Equivalence, NormalizationStep, ScoringRules } from "../contracts/content-schema.ts";

/** Bump when a change to normalization, alignment or pass rules can change a score. */
export const SCORING_VERSION = "1.0.0";

const STEP_FNS: Record<NormalizationStep, (text: string) => string> = {
  unify_apostrophes: (t) => t.replace(/[‘’ʼ]/g, "'"),
  lowercase: (t) => t.toLowerCase(),
  // Double quotes anywhere; single quotes only at word edges, so "don't" keeps its apostrophe.
  strip_quote_marks: (t) => t.replace(/["“”]|(^|\s)'|'(?=\s|$)/g, "$1"),
  strip_punctuation: (t) => t.replace(/[.,;:!?()—–]/g, " "),
  collapse_whitespace: (t) => t.replace(/\s+/g, " ").trim(),
};

/** The scoring rules' normalization steps, in the order given. */
export function normalizeText(text: string, steps: readonly NormalizationStep[]): string {
  return steps.reduce((acc, step) => STEP_FNS[step](acc), text);
}

/**
 * Forms every edition in a language accepts on top of its own `equivalences`: contractions a
 * transcriber writes for words read in full. Data per language, so a new language adds a key.
 */
export const BUILTIN_EQUIVALENCES: Readonly<Record<string, readonly (readonly string[])[]>> = {
  en: [
    ["it's", "it is"],
    ["that's", "that is"],
    ["he's", "he is"],
    ["i'm", "i am"],
    ["we're", "we are"],
    ["you're", "you are"],
    ["they're", "they are"],
    ["can't", "cannot", "can not"],
    ["won't", "will not"],
    ["doesn't", "does not"],
    ["isn't", "is not"],
    ["i've", "i have"],
    ["we've", "we have"],
    ["shouldn't", "should not"],
  ],
};

/** Hesitation sounds a transcript may contain. Removed from the spoken side only. */
export const FILLER_WORDS: Readonly<Record<string, readonly string[]>> = {
  en: ["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "hmm", "mm", "mhm"],
};

/** Words that sound the same: a transcriber may write either, so speech scores them as equal. */
export const HOMOPHONES: Readonly<Record<string, readonly (readonly string[])[]>> = {
  en: [
    ["son", "sun"],
    ["morning", "mourning"],
    ["new", "knew", "gnu"],
    ["know", "no"],
    ["knows", "nose"],
    ["one", "won"],
    ["two", "to", "too"],
    ["four", "for", "fore"],
    ["there", "their", "they're"],
    ["him", "hymn"],
    ["whole", "hole"],
    ["our", "hour"],
    ["would", "wood"],
    ["right", "write", "rite"],
    ["be", "bee"],
    ["see", "sea"],
    ["peace", "piece"],
    ["great", "grate"],
    ["holy", "wholly"],
    ["prophet", "profit"],
    ["heal", "heel"],
    ["way", "weigh"],
    ["through", "threw"],
    ["reign", "rain", "rein"],
    ["praise", "prays", "preys"],
    ["here", "hear"],
    ["night", "knight"],
    ["sole", "soul"],
    ["seen", "scene"],
    ["made", "maid"],
    ["died", "dyed"],
    ["lord's", "lords"],
    ["god's", "gods"],
  ],
};

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINALS: Readonly<Record<string, string>> = { "1st": "first", "2nd": "second", "3rd": "third" };

/** "16" -> ["sixteen"], "42" -> ["forty", "two"]; English only, 0-999. Other numbers stay digits. */
function spellNumber(token: string, locale: string): string[] {
  if (!locale.startsWith("en")) return [token];
  if (ORDINALS[token]) return [ORDINALS[token]];
  if (!/^\d{1,3}$/.test(token)) return [token];
  const n = Number(token);
  const words: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) words.push(ONES[hundreds], "hundred");
  if (rest > 0 || n === 0) {
    if (rest < 20) words.push(ONES[rest]);
    else {
      words.push(TENS[Math.floor(rest / 10)]);
      if (rest % 10) words.push(ONES[rest % 10]);
    }
  }
  return words;
}

/** The language of a locale id: "en-GB" -> "en". */
export function languageOf(locale: string): string {
  return locale.split("-")[0].toLowerCase();
}

/**
 * One word of text after normalization. `word` is the index of the whitespace-separated
 * word in the original text it came from, so results can be shown on the verse as written.
 */
export interface Token {
  text: string;
  /** First and last original word this token covers (a folded "do not" covers two). */
  firstWord: number;
  lastWord: number;
}

/** Splits normalized text into matching tokens, one original word at a time. */
function rawTokens(text: string, rules: ScoringRules, locale: string): Token[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: Token[] = [];
  words.forEach((word, index) => {
    const normalized = normalizeText(word, rules.normalization)
      .replace(/[-/]/g, " ")
      .replace(/[^\p{L}\p{N}'\s]/gu, "")
      .replace(/(^|\s)'+|'+(?=\s|$)/g, "$1");
    for (const piece of normalized.split(/\s+/).filter(Boolean)) {
      for (const spelled of spellNumber(piece, languageOf(locale))) {
        out.push({ text: spelled, firstWord: index, lastWord: index });
      }
    }
  });
  return out;
}

/** Equivalence groups as token lists, with a canonical token that can't clash with a real word. */
export interface EquivalenceTable {
  groups: { canonical: string; forms: string[][] }[];
  /** Longest form, in tokens. */
  maxLength: number;
}

export function equivalenceTable(rules: ScoringRules, locale: string): EquivalenceTable {
  const all: readonly (readonly string[])[] = [
    ...rules.equivalences.map((e: Equivalence) => e.forms),
    ...(BUILTIN_EQUIVALENCES[languageOf(locale)] ?? []),
  ];
  const groups = all.map((forms) => {
    const tokenForms = forms.map((f) => normalizeText(f, rules.normalization).split(" ").filter(Boolean));
    return { canonical: `=${tokenForms[0].join("_")}`, forms: tokenForms };
  });
  const maxLength = Math.max(1, ...groups.flatMap((g) => g.forms.map((f) => f.length)));
  return { groups, maxLength };
}

/** Replaces each equivalence form (longest first, left to right) with its group's canonical token. */
export function foldEquivalences(tokens: readonly Token[], table: EquivalenceTable): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < tokens.length) {
    let folded = false;
    for (let len = Math.min(table.maxLength, tokens.length - i); len >= 1 && !folded; len--) {
      const slice = tokens.slice(i, i + len).map((t) => t.text);
      for (const group of table.groups) {
        if (group.forms.some((f) => f.length === len && f.every((w, k) => w === slice[k]))) {
          out.push({ text: group.canonical, firstWord: tokens[i].firstWord, lastWord: tokens[i + len - 1].lastWord });
          i += len;
          folded = true;
          break;
        }
      }
    }
    if (!folded) {
      out.push(tokens[i]);
      i += 1;
    }
  }
  return out;
}

/** Normalized, number-spelled, equivalence-folded tokens of `text`. */
export function tokenize(text: string, rules: ScoringRules, locale: string, table = equivalenceTable(rules, locale)): Token[] {
  return foldEquivalences(rawTokens(text, rules, locale), table);
}

/** Token texts only. */
export function tokenTexts(text: string, rules: ScoringRules, locale: string): string[] {
  return tokenize(text, rules, locale).map((t) => t.text);
}

/** Levenshtein distance, for near spellings ("commends" / "commands"). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * True when two different tokens are close enough to be a slip of the tongue, the keyboard or
 * the transcriber: one edit for words of 4-6 letters, two for longer words. Short words never are,
 * so "he" / "we" stay different words.
 */
export function isNearSpelling(a: string, b: string): boolean {
  if (a === b || a.startsWith("=") || b.startsWith("=")) return false;
  const shorter = Math.min(a.length, b.length);
  if (shorter < 4) return false;
  const allowed = shorter >= 7 ? 2 : 1;
  return editDistance(a, b) <= allowed;
}

/** A lookup from word to its homophone group id, for one language. */
export function homophoneIndex(locale: string): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  (HOMOPHONES[languageOf(locale)] ?? []).forEach((group, id) => group.forEach((w) => map.set(w, id)));
  return map;
}
