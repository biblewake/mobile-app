/**
 * IDs contract, v1.0.1 (draft). Human-readable version: docs/contracts/ids.md.
 *
 * Plain types, constants and dependency-free pure helpers only. Other contract
 * files import from here with `import type` so Node's type stripping (used by
 * the .test.mjs files) never has to resolve an extensionless value import.
 */

export const IDS_CONTRACT_VERSION = "1.0.1";

/** A string tagged with a brand so different ID kinds cannot be mixed up. */
type Brand<T, B extends string> = T & { readonly __brand: B };

// ---------------------------------------------------------------------------
// Runtime record IDs (UUIDs)
// ---------------------------------------------------------------------------

/** Lowercase, hyphenated RFC 9562 UUID of any version. */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** Lowercase, hyphenated version 4 (random) UUID. */
export const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** Lowercase, hyphenated version 5 (name-based, SHA-1) UUID. */
export const UUID_V5_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Supabase Auth user id (`auth.users.id`). Server-generated. Never in URLs, deep links or logs. */
export type UserId = Brand<string, "UserId">;
/** One app install on one device. UUIDv4, generated on first launch, kept in device storage. */
export type InstallationId = Brand<string, "InstallationId">;
/** A user's alarm definition. UUIDv4, generated on the device so alarms can be created offline. */
export type AlarmId = Brand<string, "AlarmId">;
/**
 * One firing of an alarm. Scheduled firings use a deterministic UUIDv5
 * (see ALARM_OCCURRENCE_NAMESPACE); test rings use a random UUIDv4.
 * Snoozes re-ring the same occurrence and keep its id.
 */
export type AlarmOccurrenceId = Brand<string, "AlarmOccurrenceId">;
/** One attempt at one activity, start to finish. UUIDv4, generated on the device; the settlement idempotency key. */
export type ActivitySessionId = Brand<string, "ActivitySessionId">;

// ---------------------------------------------------------------------------
// Alarm occurrence IDs
// ---------------------------------------------------------------------------

/**
 * UUIDv5 namespace for scheduled alarm occurrences. Fixed forever: changing it
 * would give every future occurrence a different id.
 */
export const ALARM_OCCURRENCE_NAMESPACE = "eb40ead3-8726-463a-9aef-06a1deff547e";

/**
 * The instant a scheduled occurrence was due, in UTC, minute precision:
 * `YYYY-MM-DDTHH:MM:00Z`. Always the planned fire time, never the actual ring
 * time, so every code path (JS, Android, iOS, boot receiver) derives the same id.
 */
export type ScheduledForUtc = Brand<string, "ScheduledForUtc">;
export const SCHEDULED_FOR_UTC_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:00Z$/;

/** How an occurrence came to ring. Only `scheduled` occurrences can ever earn rewards. */
export const ALARM_OCCURRENCE_KINDS = ["scheduled", "test"] as const;
export type AlarmOccurrenceKind = (typeof ALARM_OCCURRENCE_KINDS)[number];

/** The UUIDv5 name for a scheduled occurrence: `<alarmId>|<scheduledForUtc>`, both lowercase. */
export function alarmOccurrenceName(alarmId: AlarmId | string, scheduledForUtc: ScheduledForUtc | string): string {
  return `${alarmId.toLowerCase()}|${scheduledForUtc}`;
}

/**
 * Reference vectors every implementation (TypeScript, Kotlin, Swift, SQL) must
 * reproduce: uuidv5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId, scheduledForUtc)).
 */
export const ALARM_OCCURRENCE_TEST_VECTORS = [
  {
    alarmId: "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c",
    scheduledForUtc: "2026-12-08T06:30:00Z",
    occurrenceId: "6d2be8c1-8bb1-5c33-bd72-ace3e76d899c",
  },
  {
    alarmId: "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c",
    scheduledForUtc: "2026-12-09T06:30:00Z",
    occurrenceId: "32134c82-2b6b-508f-a829-c36754d647ee",
  },
  {
    alarmId: "9a1c0d2e-3b4f-4a5b-8c6d-7e8f9a0b1c2d",
    scheduledForUtc: "2027-03-14T13:00:00Z",
    occurrenceId: "3f48c109-0313-5f4a-9679-6e0ab2ca12d6",
  },
] as const;

// ---------------------------------------------------------------------------
// Content IDs (readable slugs)
// ---------------------------------------------------------------------------

/** Lowercase ASCII words joined by single hyphens, 1-64 characters. Language-neutral, never shown to users. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX_LENGTH = 64;

/** A pathway, e.g. `rooted-in-the-word`. Assigned by A1 when the pathway is created; never renamed. */
export type PathwaySlug = Brand<string, "PathwaySlug">;
/** A unit within its pathway: `unit-NN`, two digits, e.g. `unit-01`. Never reused within a pathway. */
export type UnitSlug = Brand<string, "UnitSlug">;
export const UNIT_SLUG_PATTERN = /^unit-\d{2}$/;
/** A passage within its unit, derived from its reference, e.g. `jhn-3-16`, `lam-3-22-23`. See passageSlug(). */
export type PassageSlug = Brand<string, "PassageSlug">;
export const PASSAGE_SLUG_PATTERN = /^(?:[1-3][a-z]{2}|[a-z]{3})-\d{1,3}-\d{1,3}(?:-\d{1,3}(?:-\d{1,3})?)?$/;

/** `<pathway>/<unit>`, e.g. `rooted-in-the-word/unit-01`. */
export type UnitPath = Brand<string, "UnitPath">;
/** `<pathway>/<unit>/<passage>`, e.g. `rooted-in-the-word/unit-01/jhn-3-16`. The id of a passage-in-a-unit. */
export type PassagePath = Brand<string, "PassagePath">;
export const UNIT_PATH_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\/unit-\d{2}$/;
export const PASSAGE_PATH_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*\/unit-\d{2}\/(?:[1-3][a-z]{2}|[a-z]{3})-\d{1,3}-\d{1,3}(?:-\d{1,3}(?:-\d{1,3})?)?$/;

// ---------------------------------------------------------------------------
// Scripture references and editions
// ---------------------------------------------------------------------------

/**
 * USFM book codes for the 66 books of the Protestant canon, in canonical order.
 * engwebp's source files are USFM, so these are the keys verse text is seeded by.
 */
export const USFM_BOOKS = [
  "GEN", "EXO", "LEV", "NUM", "DEU", "JOS", "JDG", "RUT", "1SA", "2SA", "1KI", "2KI",
  "1CH", "2CH", "EZR", "NEH", "EST", "JOB", "PSA", "PRO", "ECC", "SNG", "ISA", "JER",
  "LAM", "EZK", "DAN", "HOS", "JOL", "AMO", "OBA", "JON", "MIC", "NAM", "HAB", "ZEP",
  "HAG", "ZEC", "MAL",
  "MAT", "MRK", "LUK", "JHN", "ACT", "ROM", "1CO", "2CO", "GAL", "EPH", "PHP", "COL",
  "1TH", "2TH", "1TI", "2TI", "TIT", "PHM", "HEB", "JAS", "1PE", "2PE", "1JN", "2JN",
  "3JN", "JUD", "REV",
] as const;
export type UsfmBook = (typeof USFM_BOOKS)[number];

/**
 * A contiguous verse range. Language-neutral: display names ("John", "Juan")
 * come from string keys `bible.books.<USFM>`, never from this object.
 */
export interface PassageRef {
  book: UsfmBook;
  chapter: number;
  verse: number;
  /** Omitted when the range ends in the same chapter. */
  endChapter?: number;
  /** Omitted for a single verse. */
  endVerse?: number;
}

/** eBible.org translation id, e.g. `engwebp`. */
export type BibleEditionId = Brand<string, "BibleEditionId">;
export const BIBLE_EDITION_ID_PATTERN = /^[a-z0-9]{3,32}$/;
/** The only edition at launch (D-008). */
export const DEFAULT_BIBLE_EDITION_ID = "engwebp";

/** BCP 47 language tag, e.g. `en`, `es`, `pt-BR`. */
export type LocaleId = Brand<string, "LocaleId">;
export const LOCALE_ID_PATTERN = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/;
/** The only content locale at launch (D-009). */
export const DEFAULT_LOCALE_ID = "en";

// ---------------------------------------------------------------------------
// Content versions
// ---------------------------------------------------------------------------

/** Per-unit content version: an integer starting at 1, bumped on any change to the unit's content. */
export type ContentVersion = Brand<number, "ContentVersion">;
/** `<unitPath>@<version>`, e.g. `rooted-in-the-word/unit-01@1`. Immutable once published. */
export type ContentVersionRef = Brand<string, "ContentVersionRef">;
export const CONTENT_VERSION_REF_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\/unit-\d{2}@[1-9]\d*$/;

// ---------------------------------------------------------------------------
// Pure helpers (no dependencies)
// ---------------------------------------------------------------------------

/** `jhn-3-16`, `lam-3-22-23`, or `gen-1-31-2-3` for a range that crosses a chapter. */
export function passageSlug(ref: PassageRef): PassageSlug {
  const head = `${ref.book.toLowerCase()}-${ref.chapter}-${ref.verse}`;
  const endChapter = ref.endChapter ?? ref.chapter;
  const endVerse = ref.endVerse ?? ref.verse;
  if (endChapter !== ref.chapter) return `${head}-${endChapter}-${endVerse}` as PassageSlug;
  if (endVerse !== ref.verse) return `${head}-${endVerse}` as PassageSlug;
  return head as PassageSlug;
}

/** Canonical machine form: `JHN 3:16`, `LAM 3:22-23`, `GEN 1:31-2:3`. Not for display. */
export function passageRefKey(ref: PassageRef): string {
  const head = `${ref.book} ${ref.chapter}:${ref.verse}`;
  const endChapter = ref.endChapter ?? ref.chapter;
  const endVerse = ref.endVerse ?? ref.verse;
  if (endChapter !== ref.chapter) return `${head}-${endChapter}:${endVerse}`;
  if (endVerse !== ref.verse) return `${head}-${endVerse}`;
  return head;
}

export function unitSlug(position: number): UnitSlug {
  return `unit-${String(position).padStart(2, "0")}` as UnitSlug;
}

export function unitPath(pathway: PathwaySlug | string, unit: UnitSlug | string): UnitPath {
  return `${pathway}/${unit}` as UnitPath;
}

export function passagePath(pathway: PathwaySlug | string, unit: UnitSlug | string, passage: PassageSlug | string): PassagePath {
  return `${pathway}/${unit}/${passage}` as PassagePath;
}

export function contentVersionRef(unit: UnitPath | string, version: ContentVersion | number): ContentVersionRef {
  return `${unit}@${version}` as ContentVersionRef;
}
