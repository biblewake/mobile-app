/**
 * Content schema contract, v1.2.0 (draft). Human-readable version: docs/contracts/content-schema.md.
 *
 * Plain types and constants only. Fixture: artifacts/mobile/fixtures/content/unit-01-gods-love.json.
 */
import type {
  BibleEditionId,
  ContentVersion,
  ContentVersionRef,
  LocaleId,
  PassagePath,
  PassageRef,
  PassageSlug,
  PathwaySlug,
  UnitPath,
  UnitSlug,
  UsfmBook,
} from "./ids";

export const CONTENT_SCHEMA_VERSION = "1.2.0";
/** Versions this contract describes. A 1.0.0 bundle stays valid: later versions only add optional fields. */
export const CONTENT_SCHEMA_VERSIONS = ["1.0.0", "1.1.0", "1.2.0"] as const;

/** Confession themes, in display order (1.1.0). Labels are `confessV3.theme.<slug>.title`. */
export const CONFESSION_THEMES = ["peace-and-trust", "identity-in-christ", "faith-and-courage", "prayer-and-hope", "gratitude"] as const;
export type ConfessionTheme = (typeof CONFESSION_THEMES)[number];

/** draft -> reviewed (founder / theology reviewer approved) -> published (served to users). */
export const REVIEW_STATUSES = ["draft", "reviewed", "published"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * Per-locale content (D-009). Keys are LocaleIds; the default locale (`en`)
 * is always present. Adding a language adds keys, never columns.
 */
export type Localized<T> = Readonly<Record<LocaleId | string, T>>;

/**
 * Per-edition content: anything that quotes or splits the verse text
 * (chunks, near-misses, display notes). An edition has exactly one locale.
 */
export type PerEdition<T> = Readonly<Record<BibleEditionId | string, T>>;

export interface BibleEdition {
  id: BibleEditionId;
  locale: LocaleId;
  /** String key for the edition's display name, e.g. `bible.editions.engwebp`. */
  nameKey: string;
  textDirection: "ltr" | "rtl";
  source: {
    url: string;
    /** `YYYY-MM-DD`: when the source files were fetched. */
    retrievedOn: string;
    format: "usfm";
  };
  license: "public_domain";
}

/** One verse of one edition, exactly as in the edition's source. Never generated or typed from memory (D-008). */
export interface VerseText {
  edition: BibleEditionId;
  book: UsfmBook;
  chapter: number;
  verse: number;
  text: string;
}

export interface Pathway {
  slug: PathwaySlug;
  /** Added in 1.2.0. `confession`: only for Confess, so it is never a branch of the Scripture tree. Absent means both. */
  use?: "confession";
  /** Order among pathways, from 1. */
  position: number;
  title: Localized<string>;
  reviewStatus: ReviewStatus;
}

export interface Unit {
  slug: UnitSlug;
  path: UnitPath;
  pathway: PathwaySlug;
  /** Order within the pathway, from 1. */
  position: number;
  contentVersion: ContentVersion;
  contentVersionRef: ContentVersionRef;
  reviewStatus: ReviewStatus;
  title: Localized<string>;
  /** Passage slugs in teaching order. */
  passages: PassageSlug[];
}

export interface WordExplanation {
  /** The word or phrase as it appears in the verse text. */
  term: string;
  meaning: string;
}

/** A known alternative wording (often from another translation) accepted as a near-miss during early practice. */
export interface NearMiss {
  /** Normalized phrase from this edition's text. */
  expected: string;
  /** Normalized phrases that count as a near-miss rather than a failure. */
  accepted: string[];
}

export const DISPLAY_NOTE_KINDS = ["unclosed_quote"] as const;
export type DisplayNoteKind = (typeof DISPLAY_NOTE_KINDS)[number];

/** How a passage is shown when it differs from the raw source text. The spoken / scored words never change. */
export interface DisplayNote {
  /** `unclosed_quote`: the quotation continues past the passage, so the source has no closing mark. */
  kind: DisplayNoteKind;
  /**
   * `as_source` (default): show the edition text unaltered. The "World English Bible" name may be used
   * only with unaltered text, so `close_at_end` and `drop_marks` need the founder's explicit decision.
   */
  handling: "as_source" | "close_at_end" | "drop_marks";
  status: "provisional" | "decided";
}

export const NOTE_AUDIENCES = ["reviewer", "display", "product", "learning"] as const;
/** Internal note for reviewers and engineers. Never shown to users, so not localized. */
export interface AuthorNote {
  audience: (typeof NOTE_AUDIENCES)[number];
  text: string;
}

export interface Passage {
  slug: PassageSlug;
  path: PassagePath;
  /** Order within the unit, from 1. */
  position: number;
  ref: PassageRef;
  /** 1 (easiest) to 5. */
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** Memorization chunks per edition. Joined and normalized, they equal the passage text. */
  chunks: PerEdition<string[]>;
  explanations: Localized<WordExplanation[]>;
  /** Optional background shown on request. */
  context: Localized<string> | null;
  /** A first-person paraphrase, never Bible text; always labeled as paraphrase in the UI. */
  confession: {
    kind: "paraphrase";
    text: Localized<string>;
    /** Added in 1.1.0. Themes this confession belongs to; absent means none. Readers ignore names they don't know. */
    themes?: ConfessionTheme[];
  };
  nearMisses: PerEdition<NearMiss[]>;
  display: PerEdition<DisplayNote[]>;
  notes: AuthorNote[];
}

/** Applied in this order to both the expected text and the transcript before matching. */
export const NORMALIZATION_STEPS = [
  "unify_apostrophes",
  "lowercase",
  "strip_quote_marks",
  "strip_punctuation",
  "collapse_whitespace",
] as const;
export type NormalizationStep = (typeof NORMALIZATION_STEPS)[number];

/** Forms that score as exactly equal (contractions, compound spellings). Normalized text. */
export interface Equivalence {
  forms: string[];
}

export interface ScoringRules {
  edition: BibleEditionId;
  normalization: NormalizationStep[];
  equivalences: Equivalence[];
}

/** One unit at one content version, as shipped to the device and cached for offline use. */
export interface ContentBundle {
  schemaVersion: (typeof CONTENT_SCHEMA_VERSIONS)[number];
  pathway: Pathway;
  unit: Unit;
  editions: BibleEdition[];
  /** Every verse the unit's passages cover, for every edition in `editions`. */
  verses: VerseText[];
  passages: Passage[];
  scoring: ScoringRules[];
}

/** String keys the UI uses for content labels (D-009). Values live in the i18n string files. */
export const CONTENT_STRING_KEYS = {
  confessionParaphraseLabel: "content.confession.paraphraseLabel",
  bookName: (book: UsfmBook) => `bible.books.${book}`,
  editionName: (edition: BibleEditionId | string) => `bible.editions.${edition}`,
} as const;
