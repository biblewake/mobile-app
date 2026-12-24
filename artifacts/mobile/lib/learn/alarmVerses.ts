/**
 * Alarm verses from the seeded content only (QA-05, rule 1, D-008).
 *
 * An alarm's verse is a content passage in the release edition (`engwebp`), with its text joined
 * from the bundle's verses: never a hard-coded list, never generated, never typed by hand. Alarms
 * saved before this (the old NIV list, or text from the retired `verses` function) are resolved to
 * the WEB passage with the same reference when there is one, and to the default passage when there
 * isn't, so no alarm ever recites or shows non-WEB text.
 *
 * Pure, so the tests run it in Node. The app formats references through i18n (`formatRef`).
 */
import type { ContentBundle, Localized, Passage } from "../contracts/content-schema.ts";
import type { PassageRef } from "../contracts/ids.ts";
import type { AlarmScripture } from "../contracts/reward-settlement.ts";
import { passageText } from "./exercises.ts";

export interface AlarmVerseChoice {
  passagePath: string;
  ref: PassageRef;
  /** The version of the unit it came from, for settlement. */
  contentVersionRef: string;
  /** The unit it belongs to, for grouping in the picker. */
  unitTitle: Localized<string>;
  /** The passage text in the edition, exactly as seeded. */
  text: string;
}

/** Every passage of every bundle, in pathway, unit and teaching order. */
export function alarmVerseChoices(bundles: readonly ContentBundle[], edition: string): AlarmVerseChoice[] {
  const ordered = [...bundles].sort((a, b) => a.pathway.position - b.pathway.position || a.unit.position - b.unit.position);
  const out: AlarmVerseChoice[] = [];
  for (const bundle of ordered) {
    if (!bundle.editions.some((e) => e.id === edition)) continue;
    const bySlug = new Map(bundle.passages.map((p) => [p.slug, p]));
    for (const slug of bundle.unit.passages) {
      const passage = bySlug.get(slug) as Passage | undefined;
      if (!passage) continue;
      const text = passageText(bundle, passage, edition);
      if (!text) continue;
      out.push({ passagePath: passage.path, ref: passage.ref, contentVersionRef: bundle.unit.contentVersionRef, unitTitle: bundle.unit.title, text });
    }
  }
  return out;
}

/**
 * A reference reduced for matching: lower case, no spaces, any dash as "-". So "John 3:16",
 * "john 3 : 16" and "Lamentations 3:22–23" vs "Lamentations 3:22-23" compare equal.
 */
export function refKey(reference: string): string {
  return reference
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, "");
}

export interface ResolvedAlarmVerse {
  choice: AlarmVerseChoice;
  /** The reference as the app shows and stores it. */
  verseRef: string;
  verseText: string;
  /** False when the saved verse had no WEB passage and the default was used instead. */
  matched: boolean;
}

/**
 * The WEB verse for a saved alarm. Matched by reference against the choices (so a legacy "John
 * 3:16" from the NIV list becomes John 3:16 in the WEB); otherwise the first choice. Null only
 * when there is no content at all.
 */
export function resolveAlarmVerse(
  saved: { verseRef?: string | null },
  choices: readonly AlarmVerseChoice[],
  formatRef: (ref: PassageRef) => string,
): ResolvedAlarmVerse | null {
  if (choices.length === 0) return null;
  const key = saved.verseRef ? refKey(saved.verseRef) : "";
  const found = key ? choices.find((c) => refKey(formatRef(c.ref)) === key) : undefined;
  const choice = found ?? choices[0];
  return { choice, verseRef: formatRef(choice.ref), verseText: choice.text, matched: !!found };
}

/**
 * The content passage an alarm's recital practised, for settlement (D-043), or null. It must be the
 * passage with this reference, word for word as it was recited: a verse that merely fell back to
 * the default, or an older text, never counts toward someone's mastery of another one.
 */
export function recitedPassage(
  recited: { reference: string; text: string },
  choices: readonly AlarmVerseChoice[],
  edition: string,
  formatRef: (ref: PassageRef) => string,
): AlarmScripture | null {
  const found = recited.text ? resolveAlarmVerse({ verseRef: recited.reference }, choices, formatRef) : null;
  if (!found?.matched || found.choice.text !== recited.text) return null;
  const { passagePath, contentVersionRef, ref } = found.choice;
  return { passagePath, contentVersionRef, ref, edition } as AlarmScripture;
}

/** Choices whose reference or text contains the query (case-insensitive). */
export function searchAlarmVerses(
  choices: readonly AlarmVerseChoice[],
  query: string,
  formatRef: (ref: PassageRef) => string,
): AlarmVerseChoice[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...choices];
  return choices.filter((c) => formatRef(c.ref).toLowerCase().includes(q) || c.text.toLowerCase().includes(q));
}
