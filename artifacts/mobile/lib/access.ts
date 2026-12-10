/**
 * The access switch (BW-G2-09, D-011): the one place that decides whether the app is free or
 * premium, and where the root gate sends a user. Everything is free for now.
 *
 * Who reads it:
 * - the root gate (app/_layout.tsx) through `resolveAppAccess`, then lib/rootGate.ts
 * - RevenueCat (lib/revenuecat.tsx), the free-access calls and the Android review grant
 *   (context/AuthContext.tsx) and the Settings upsell through `isBillingActive`. While
 *   everything is free none of them runs: RevenueCat is never configured or asked for
 *   CustomerInfo, and no trial or review request is made. The code stays wired but dormant.
 * - any future feature check through `hasFullAccess`
 *
 * Alarm safety (EXECUTION_PLAN rule 2, D-006): access is never in the alarm's stop path. The
 * root gate checks the alarm flow before access (lib/rootGate.ts, navigation contract §3.4), so
 * no access answer, in either mode, can redirect away from or cover a ringing alarm. The alarm
 * modules never import this file (lib/access.test.mjs checks both).
 *
 * To turn premium on, once the founder decides the free/premium split: set ACCESS_MODE to
 * "premium" and run `pnpm test`. That one line brings back the trial, review-grant and
 * subscription checks below, the RevenueCat queries and the Settings upsell. The plan for
 * existing subscribers (D-011) is needed first.
 *
 * Pure and dependency-free, so the Node tests run it directly.
 */

export type AccessMode = "all_free" | "premium";

/** D-011 (2026-12-07): everything is free. The one switch. */
export const ACCESS_MODE: AccessMode = "all_free";

/** Where the root gate sends the app (lib/rootGate.ts maps it to the contract's AccessState). */
export type AccessDestination = "loading" | "onboarding" | "paywall" | "tabs";

export interface AccessInput {
  /** The onboarding flag from storage; null until it has been read. */
  onboardingComplete: boolean | null;
  authLoading: boolean;
  hasUser: boolean;
  isGuest: boolean;
  isAnonymous: boolean;
  // Premium only. Ignored while everything is free.
  freeTrialLoading: boolean;
  freeTrialActive: boolean;
  reviewAccessDecisionLoading: boolean;
  hasAndroidReviewAccess: boolean;
  subscriptionLoading: boolean;
  isSubscribed: boolean;
  /** Android: account-scoped checks (review grant, RevenueCat identity) settle before onboarding shows. */
  enforceAccountScopedAccess: boolean;
}

/** Whether billing runs at all: RevenueCat, the free-access calls, the review grant, the upsell. */
export function isBillingActive(mode: AccessMode = ACCESS_MODE): boolean {
  return mode === "premium";
}

/** What a user may use: everything while free; with premium, a subscription, trial or review grant. */
export function hasFullAccess(
  entitlement: { isSubscribed: boolean; freeTrialActive: boolean; reviewAccess: boolean },
  mode: AccessMode = ACCESS_MODE,
): boolean {
  if (mode === "all_free") return true;
  return entitlement.isSubscribed || entitlement.freeTrialActive || entitlement.reviewAccess;
}

/**
 * The root gate's access decision.
 *
 * Everything free: onboarding, then the app. The only waits are the onboarding flag and the
 * session restore, both local. No trial, review or subscription input is read, so billing can
 * never leave the app on a spinner or a paywall, and "paywall" is never returned.
 *
 * Premium: the subscription decision, which fails closed. While any check is unresolved the
 * answer is "loading" (never the paywall, never the app), and the app opens only on a verified
 * grant.
 */
export function resolveAppAccess(input: AccessInput, mode: AccessMode = ACCESS_MODE): AccessDestination {
  if (mode === "premium") return resolvePremiumAccess(input);
  if (input.onboardingComplete === null) return "loading";
  if (!input.onboardingComplete) return "onboarding";
  if (input.authLoading) return "loading";
  if (!input.hasUser && !input.isGuest) return "onboarding";
  return "tabs";
}

/** The pre-D-011 routing (formerly `resolveAccessDestination` in lib/accessGate.ts), unchanged. */
function resolvePremiumAccess({
  onboardingComplete,
  authLoading,
  freeTrialLoading,
  freeTrialActive,
  hasUser,
  isGuest,
  isAnonymous,
  reviewAccessDecisionLoading,
  hasAndroidReviewAccess,
  subscriptionLoading,
  isSubscribed,
  enforceAccountScopedAccess,
}: AccessInput): AccessDestination {
  if (onboardingComplete === null) return "loading";
  if (!enforceAccountScopedAccess && !onboardingComplete) return "onboarding";
  if (authLoading) return "loading";
  // A restored account finishes its account-scoped checks before onboarding is shown, so the
  // Welcome screen doesn't flash while RevenueCat switches away from a previous device user.
  if (enforceAccountScopedAccess && hasUser && !isAnonymous) {
    if (reviewAccessDecisionLoading) return "loading";
  }
  if (!onboardingComplete) return "onboarding";
  if (!hasUser && !isGuest) return "onboarding";
  if (reviewAccessDecisionLoading) return "loading";
  if (hasAndroidReviewAccess) return "tabs";
  if (freeTrialLoading) return "loading";
  if (freeTrialActive) return "tabs";
  if (subscriptionLoading) return "loading";
  if (isSubscribed) return "tabs";
  return "paywall";
}

/** Whether a server-issued trial end timestamp is still in the future. Premium only. */
export function isFreeTrialActive(endsAt: string | null | undefined, now = Date.now()): boolean {
  if (!endsAt) return false;
  const endTime = Date.parse(endsAt);
  return Number.isFinite(endTime) && now < endTime;
}
