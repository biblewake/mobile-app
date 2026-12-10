/**
 * Sends the onboarding analytics events (events contract, A5). Each step is
 * sent once, the first time the user moves on from it (the draft remembers
 * which), so going back and forth never inflates the funnel. Never sends a
 * user id or a name.
 */
import { mpTrack } from "@/lib/mixpanel";
import { onboardingCompletedEvent, stepCompletedEvent, type OnboardingEvent, type OnboardingStepId } from "@/lib/onboarding/events";

import { getOnboardingDraft, updateOnboardingDraft } from "./draft";

/** The one transport line. A7 swaps it for the new event pipeline (BW-G2-09). */
function send(event: OnboardingEvent): void {
  mpTrack(event.name, event.properties);
}

/** The user moved on from `step`; `skipped` when they chose Skip, Not now or Maybe later. */
export function trackStepCompleted(step: OnboardingStepId, opts: { skipped?: boolean } = {}): void {
  const draft = getOnboardingDraft();
  if (opts.skipped && !draft.skippedSteps.includes(step)) {
    updateOnboardingDraft({ skippedSteps: [...draft.skippedSteps, step] });
  }
  if (draft.completedSteps.includes(step)) return;
  updateOnboardingDraft({ completedSteps: [...getOnboardingDraft().completedSteps, step] });
  send(stepCompletedEvent(step));
}

/** Onboarding finished; call before the draft is cleared. */
export function trackOnboardingCompleted(): void {
  send(onboardingCompletedEvent(getOnboardingDraft().skippedSteps));
}
