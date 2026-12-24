/**
 * Sends the onboarding analytics events (events contract, A5). Each step is
 * sent once, the first time the user moves on from it (the draft remembers
 * which), so going back and forth never inflates the funnel. Never sends a
 * user id or a name.
 */
import { ONBOARDING_PAGES } from "@/lib/contracts/navigation";
import { track } from "@/features/analytics";
import { isNewlyCreatedAccount, type SignUpMethod } from "@/lib/analytics/accountEvents";
import { supabase } from "@/lib/supabase";
import { INTRO_STEPS, type IntroStep } from "@/lib/onboarding/intro";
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

/** One screen of the intro: its name and place only, never an answer. */
export function trackIntroStep(step: IntroStep, skipped: boolean) {
  const id = "intro." + step;
  const { skippedSteps, completedSteps } = getOnboardingDraft();
  if (skipped && !skippedSteps.includes(id)) updateOnboardingDraft({ skippedSteps: [...skippedSteps, id] });
  if (completedSteps.includes(id)) return;
  updateOnboardingDraft({ completedSteps: [...completedSteps, id] });
  track("onboarding_step_completed", { step, step_index: INTRO_STEPS.indexOf(step) });
}

/** Only the contract slug and ordinal, never the questionnaire answers. */
export function trackPage(page: number, skipped: boolean) {
  const step = ONBOARDING_PAGES[page - 1];
  if (!step) return;
  const id = "page." + step;
  const { skippedSteps, completedSteps } = getOnboardingDraft();
  if (skipped && !skippedSteps.includes(id)) updateOnboardingDraft({ skippedSteps: [...skippedSteps, id] });
  if (completedSteps.includes(id)) return;
  updateOnboardingDraft({ completedSteps: [...completedSteps, id] });
  track("onboarding_step_completed", { step, step_index: page - 1 });
}
