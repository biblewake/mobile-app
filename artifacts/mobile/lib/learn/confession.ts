/**
 * Confessions (BW-G2-08): the settlement body and the small decisions around it. Pure, so the
 * tests run it in Node; the screen is features/learn/confession/.
 *
 * A confession is a first-person paraphrase of a passage, never Bible text, always labelled as a
 * paraphrase (content schema). It is never scored (reward settlement, design question 8): saying
 * it aloud, praying it silently and reading it all count the same. Nothing the user says is
 * recorded or sent.
 */
import type { ContentBundle, Localized, Passage } from "../contracts/content-schema.ts";
import type { ConfessionRequest } from "../contracts/reward-settlement.ts";

export const CONFESSION_MODES = ["spoken", "silent", "read"] as const;
export type ConfessionMode = (typeof CONFESSION_MODES)[number];

/**
 * The locale the confession was shown in: the user's language if the content has it, then its
 * base language ("pt-BR" -> "pt"), then the default `en`. The same fallback the screen uses
 * (features/learn/content.ts `localized`), so the request names what was actually on screen.
 */
export function shownLocale(text: Localized<string>, language: string): string {
  if (text[language] !== undefined) return language;
  const base = language.split("-")[0];
  if (text[base] !== undefined) return base;
  return "en";
}

/** The passage a confession id names. Confession ids are passage slugs for now (navigation contract §3.2). */
export function findConfession(bundles: readonly ContentBundle[], confessionId: string): { bundle: ContentBundle; passage: Passage } | null {
  for (const bundle of bundles) {
    const passage = bundle.passages.find((p) => p.slug === confessionId);
    if (passage) return { bundle, passage };
  }
  return null;
}

export type ConfessionBodyFields = Pick<
  ConfessionRequest,
  "activitySessionId" | "startedAtUtc" | "completedAtUtc" | "passagePath" | "contentVersionRef" | "locale" | "mode" | "completed"
>;

/** The fields of a `ConfessionRequest` the confession decides (the settlement client adds the rest). */
export function confessionBody(input: {
  bundle: ContentBundle;
  passage: Passage;
  language: string;
  mode: ConfessionMode;
  activitySessionId: string;
  startedAtUtc: string;
  completedAtUtc: string;
}): ConfessionBodyFields {
  return {
    activitySessionId: input.activitySessionId as ConfessionRequest["activitySessionId"],
    startedAtUtc: input.startedAtUtc as ConfessionRequest["startedAtUtc"],
    completedAtUtc: input.completedAtUtc as ConfessionRequest["completedAtUtc"],
    passagePath: input.passage.path,
    contentVersionRef: input.bundle.unit.contentVersionRef,
    locale: shownLocale(input.passage.confession.text, input.language),
    mode: input.mode,
    completed: true,
  };
}
