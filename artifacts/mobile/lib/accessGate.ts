export type RevenueCatInitializationStatus =
  | "idle"
  | "initializing"
  | "ready"
  | "failed";

export type AccessDestination = "loading" | "onboarding" | "paywall" | "tabs";
export type OnboardingCompletionStatus = "idle" | "running" | "failed";
export type RevenueCatIdentityStatus = "syncing" | "ready" | "failed";

export interface SubscriptionReadiness {
  initializationStatus: RevenueCatInitializationStatus;
  hasCustomerInfo: boolean;
  customerInfoIsError: boolean;
}

export interface AccessGateInput {
  onboardingComplete: boolean | null;
  authLoading: boolean;
  freeTrialLoading: boolean;
  freeTrialActive: boolean;
  hasUser: boolean;
  isGuest: boolean;
  isAnonymous: boolean;
  reviewAccessDecisionLoading: boolean;
  hasAndroidReviewAccess: boolean;
  subscriptionLoading: boolean;
  isSubscribed: boolean;
  enforceAccountScopedAccess: boolean;
}

/**
 * Access remains unresolved until RevenueCat either returns CustomerInfo or
 * reaches a terminal initialization/query failure. Offerings are intentionally
 * absent: product loading must never decide whether a user can enter the app.
 */
export function isSubscriptionAccessLoading({
  initializationStatus,
  hasCustomerInfo,
  customerInfoIsError,
}: SubscriptionReadiness): boolean {
  if (
    initializationStatus === "idle" ||
    initializationStatus === "initializing"
  ) {
    return true;
  }

  if (initializationStatus === "failed") {
    return false;
  }

  return !hasCustomerInfo && !customerInfoIsError;
}

export function isRevenueCatIdentityAccessLoading({
  initializationStatus,
  authLoading,
  identityStatus,
}: {
  initializationStatus: RevenueCatInitializationStatus;
  authLoading: boolean;
  identityStatus: RevenueCatIdentityStatus;
}): boolean {
  return (
    initializationStatus === "ready" &&
    (authLoading || identityStatus === "syncing")
  );
}

export function shouldAdvanceReturningAccountToPaywall({
  currentStep,
  onboardingComplete,
  hasAuthenticatedUser,
}: {
  currentStep: number;
  onboardingComplete: boolean;
  hasAuthenticatedUser: boolean;
}): boolean {
  return hasAuthenticatedUser && !onboardingComplete && currentStep < 29;
}

/** Pure routing decision used by the root gate and its regression tests. */
export function resolveAccessDestination({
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
}: AccessGateInput): AccessDestination {
  if (onboardingComplete === null) return "loading";
  if (!enforceAccountScopedAccess && !onboardingComplete) return "onboarding";
  if (authLoading) return "loading";
  // A restored account must finish its account-scoped access checks before the
  // onboarding navigator is exposed. This prevents a Welcome-screen flash
  // while RevenueCat switches away from a previous device user.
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

/** Whether a server-issued trial end timestamp is still in the future. */
export function isFreeTrialActive(
  endsAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!endsAt) return false;
  const endTime = Date.parse(endsAt);
  return Number.isFinite(endTime) && now < endTime;
}

export function canStartOnboardingCompletion(
  status: OnboardingCompletionStatus,
): boolean {
  return status !== "running";
}

export function onboardingCompletionStatusAfterAttempt(
  completed: boolean,
): OnboardingCompletionStatus {
  return completed ? "running" : "failed";
}
