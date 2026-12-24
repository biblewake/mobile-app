/**
 * The onboarding analytics events (events contract, client events owned by A5). Pure builders; the
 * sender is features/onboarding/analytics.ts. No user ids, names or answers (rule 7).
 */
import type { EventProperties } from "../contracts/events.ts";
import { INTRO_STEPS } from "./intro.ts";

export type OnboardingEvent =
  | { name: "onboarding_step_completed"; properties: EventProperties<"onboarding_step_completed"> }
  | { name: "onboarding_completed"; properties: EventProperties<"onboarding_completed"> };

/** Slugs for the pages after the intro. */
const PAGE_SLUG: Readonly<Record<number, string>> = {
  10: "verse", 11: "lesson", 12: "lesson-result", 13: "why-speak", 14: "confession", 15: "confession-result",
  16: "first-spark", 18: "alarm", 19: "alarm-time", 21: "alarm-mode", 25: "commitment", 26: "preparing", 27: "account",
};

/** Every step in order; its place is `step_index`, so the funnel reads the same for everyone. */
export const STEP_SLUGS: readonly string[] = [
  ...INTRO_STEPS.map((step) => step.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)),
  ...Object.keys(PAGE_SLUG).map((page) => PAGE_SLUG[Number(page)]),
];

/** The slug of an intro step or a later page, or null for a page this version doesn't have. */
export function stepSlug(step: (typeof INTRO_STEPS)[number] | number): string | null {
  if (typeof step === "number") return PAGE_SLUG[step] ?? null;
  return STEP_SLUGS[INTRO_STEPS.indexOf(step)];
}

export function stepCompletedEvent(slug: string): OnboardingEvent {
  return { name: "onboarding_step_completed", properties: { step: slug, step_index: STEP_SLUGS.indexOf(slug) } };
}

/** `skipped_steps`: how many steps the user chose to skip ("Skip", "Not now"). */
export function onboardingCompletedEvent(skippedSteps: readonly string[]): OnboardingEvent {
  return { name: "onboarding_completed", properties: { skipped_steps: new Set(skippedSteps).size } };
}
