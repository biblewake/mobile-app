export type RevenueCatInitializationStatus =
  | "idle"
  | "initializing"
  | "ready"
  | "failed";

export type AccessDestination = "loading" | "onboarding" | "paywall" | "tabs";
export type OnboardingCompletionStatus = "idle" | "running" | "failed";

export interface SubscriptionReadiness {
  initializationStatus: RevenueCatInitializationStatus;
  hasCustomerInfo: boolean;
  customerInfoIsError: boolean;
}

export interface AccessGateInput {
  onboardingComplete: boolean | null;
  authLoading: boolean;
  hasUser: boolean;
  isGuest: boolean;
  isAnonymous: boolean;
  reviewAccessDecisionLoading: boolean;
  hasAndroidReviewAccess: boolean;
  subscriptionLoading: boolean;
  isSubscribed: boolean;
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

/** Pure routing decision used by the root gate and its regression tests. */
export function resolveAccessDestination({
  onboardingComplete,
  authLoading,
  hasUser,
  isGuest,
  isAnonymous,
  reviewAccessDecisionLoading,
  hasAndroidReviewAccess,
  subscriptionLoading,
  isSubscribed,
}: AccessGateInput): AccessDestination {
  if (onboardingComplete === null) return "loading";
  if (!onboardingComplete) return "onboarding";
  if (authLoading) return "loading";
  if (!hasUser && !isGuest) return "onboarding";
  if (reviewAccessDecisionLoading) return "loading";
  if (hasAndroidReviewAccess) return "tabs";
  if (subscriptionLoading) return "loading";
  if (isSubscribed) return "tabs";
  if (isAnonymous) return "onboarding";
  return "paywall";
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