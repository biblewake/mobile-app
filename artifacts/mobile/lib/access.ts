/**
 * The access switch (BW-G2-09, D-011): the one place that decides whether the app is free or
 * premium. Everything is free for now. All gating reads this module:
 * - the root gate (app/_layout.tsx) through `resolveAppAccess`
 * - RevenueCat (lib/revenuecat.tsx) through `isBillingActive`: while everything is free, it is
 *   never initialized and never asked for CustomerInfo. It stays wired but dormant, ready for
 *   the day the founder decides the free/premium split.
 * - any future feature check through `hasFullAccess`
 *
 * Alarm safety (rule 2): access never blocks or covers a ringing alarm. The root gate checks the
 * alarm flow before access (lib/rootGate.ts, navigation contract §3.4), and `canPresentPaywall`
 * is false whenever an alarm is ringing or its recital is open, whatever the mode.
 *
 * To turn premium on: set ACCESS_MODE to "premium" and run the gate tests. That one line brings
 * back the trial, subscription and review-access checks in `resolveAccessDestination` and the
 * RevenueCat billing queries.
 */
import { resolveAccessDestination, type AccessDestination, type AccessGateInput } from "./accessGate.ts";
import type { AlarmFlow } from "./contracts/navigation.ts";

export type AccessMode = "all_free" | "premium";

/** D-011 (2026-12-07): everything is free. The one switch. */
export const ACCESS_MODE: AccessMode = "all_free";

/** What a user may use: everything while free; with premium, a subscription, trial or review grant. */
export function hasFullAccess(
  entitlement: { isSubscribed: boolean; freeTrialActive: boolean; reviewAccess: boolean },
  mode: AccessMode = ACCESS_MODE,
): boolean {
  if (mode === "all_free") return true;
  return entitlement.isSubscribed || entitlement.freeTrialActive || entitlement.reviewAccess;
}

/** Whether RevenueCat should be initialized and asked for CustomerInfo at all. */
export function isBillingActive(mode: AccessMode = ACCESS_MODE): boolean {
  return mode === "premium";
}

/**
 * The root gate's access decision. Everything free: onboarding, then the app. No trial, review
 * or subscription check runs, so billing can never leave the app on a spinner or a paywall.
 * With premium: the full legacy decision (`resolveAccessDestination`).
 */
export function resolveAppAccess(input: AccessGateInput, mode: AccessMode = ACCESS_MODE): AccessDestination {
  if (mode === "premium") return resolveAccessDestination(input);
  if (input.onboardingComplete === null) return "loading";
  if (!input.onboardingComplete) return "onboarding";
  if (input.authLoading) return "loading";
  if (!input.hasUser && !input.isGuest) return "onboarding";
  return "tabs";
}

/** A paywall may be shown only with premium on and no alarm ringing or in its recital. */
export function canPresentPaywall(alarmFlow: AlarmFlow, mode: AccessMode = ACCESS_MODE): boolean {
  return mode === "premium" && alarmFlow === "none";
}
