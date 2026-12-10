/**
 * Sends the onboarding analytics events (events contract, A5). Each step is
 * sent once, the first time the user moves on from it (the draft remembers
 * which), so going back and forth never inflates the funnel. Never sends a
 * user id or a name.
 */
import { track } from "@/features/analytics";
import { isNewlyCreatedAccount, type SignUpMethod } from "@/lib/analytics/accountEvents";
import { supabase } from "@/lib/supabase";
import { onboardingCompletedEvent, stepCompletedEvent, type OnboardingEvent, type OnboardingStepId } from "@/lib/onboarding/events";

import { getOnboardingDraft, updateOnboardingDraft } from "./draft";

/** The one transport line: the dictionary-checked analytics client (BW-G2-09). */
function send(event: OnboardingEvent): void {
  track(event.name, event.properties);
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

/** A new anonymous account was made by finishing onboarding (`sign_up_completed`, BW-G2-09). */
export function trackAnonymousSignUp(): void {
  track("sign_up_completed", { method: "anonymous" });
}

/**
 * After a successful Apple or Google sign-in: `sign_up_completed` only if that sign-in created
 * the account, never for a returning one. Reads the local session; never throws or waits.
 */
export function trackProviderSignUp(method: Extract<SignUpMethod, "apple" | "google">): void {
  supabase.auth
    .getSession()
    .then(({ data }) => {
      if (isNewlyCreatedAccount(data.session?.user)) track("sign_up_completed", { method });
    })
    .catch(() => {});
}

/** Onboarding finished; call before the draft is cleared. */
export function trackOnboardingCompleted(): void {
  send(onboardingCompletedEvent(getOnboardingDraft().skippedSteps));
}
