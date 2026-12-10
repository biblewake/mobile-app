/**
 * The onboarding analytics events (events contract, client events owned by
 * A5): `onboarding_step_completed` (`step`, `step_index`) and
 * `onboarding_completed` (`skipped_steps`). Pure builders; the sender is
 * features/onboarding/analytics.ts. No user ids, no names (rule 7).
 * Tested in events.test.mjs.
 */
import type { EventProperties } from "../contracts/events.ts";
import { ONBOARDING_STEPS, screenById } from "../contracts/navigation.ts";

export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export type OnboardingEvent =
  | { name: "onboarding_step_completed"; properties: EventProperties<"onboarding_step_completed"> }
  | { name: "onboarding_completed"; properties: EventProperties<"onboarding_completed"> };

/** The step's route slug ("name-companion"): an identifier, never user text. */
export function onboardingStepSlug(step: OnboardingStepId): string {
  const path = screenById(step).path;
  return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * `step_index` is the step's place in the full v2 order (0-based), so the
 * funnel reads the same for returning users, who see only some steps.
 */
export function stepCompletedEvent(step: OnboardingStepId): OnboardingEvent {
  return {
    name: "onboarding_step_completed",
    properties: { step: onboardingStepSlug(step), step_index: ONBOARDING_STEPS.indexOf(step) },
  };
}

/** `skipped_steps`: how many steps the user chose to skip ("Skip", "Not now", "Maybe later"). */
export function onboardingCompletedEvent(skippedSteps: readonly string[]): OnboardingEvent {
  return { name: "onboarding_completed", properties: { skipped_steps: new Set(skippedSteps).size } };
}
