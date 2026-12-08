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

export function shouldCheckSubscription({
  onboardingComplete,
  authLoading,
  freeTrialLoading,
  freeTrialError,
  freeTrialEndsAt,
  now = Date.now(),
}: {
  onboardingComplete: boolean | null;
  authLoading: boolean;
  freeTrialLoading: boolean;
  freeTrialError: boolean;
  freeTrialEndsAt: string | null;
  now?: number;
}): boolean {
  return onboardingComplete === true &&
    !authLoading &&
    !freeTrialLoading &&
    !(freeTrialError && !freeTrialEndsAt) &&
    !isFreeTrialActive(freeTrialEndsAt, now);
}

export function hasVerifiedPaywallForIdentity({
  onboardingComplete,
  authLoading,
  freeTrialLoading,
  freeTrialError,
  freeTrialEndsAt,
  verifiedPaywallIdentityKey,
  desiredIdentityKey,
}: {
  onboardingComplete: boolean | null;
  authLoading: boolean;
  freeTrialLoading: boolean;
  freeTrialError: boolean;
  freeTrialEndsAt: string | null;
  verifiedPaywallIdentityKey: string | null;
  desiredIdentityKey: string;
}): boolean {
  return onboardingComplete === true &&
    !authLoading &&
    !freeTrialLoading &&
    !(freeTrialError && !freeTrialEndsAt) &&
    verifiedPaywallIdentityKey !== null &&
    verifiedPaywallIdentityKey === desiredIdentityKey;
}

export function isBillingAccessLoading({
  enforceAccountScopedAccess,
  identityStatus,
  identityMatchesDesired,
  authLoading,
  ...subscription
}: SubscriptionReadiness & {
  enforceAccountScopedAccess: boolean;
  identityStatus: RevenueCatIdentityStatus;
  identityMatchesDesired: boolean;
  authLoading: boolean;
}): boolean {
  if (enforceAccountScopedAccess && identityStatus === "failed") return false;
  return (
    (enforceAccountScopedAccess &&
      subscription.initializationStatus === "ready" &&
      !identityMatchesDesired) ||
    isSubscriptionAccessLoading(subscription) ||
    (enforceAccountScopedAccess &&
      isRevenueCatIdentityAccessLoading({
        initializationStatus: subscription.initializationStatus,
        authLoading,
        identityStatus,
      }))
  );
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

/** Top-level routes the root gate knows about (the first expo-router segment). */
export type GateRoute =
  | "(tabs)"
  | "onboarding"
  | "paywall"
  | "alarm-ringing"
  | (string & {})
  | undefined;
export type GateRedirect = "/(tabs)" | "/onboarding" | "/paywall" | null;

export interface GateRouteInput {
  /** `__DEV__` shortcut that skips onboarding and the paywall. */
  devSkipGates: boolean;
  accessDestination: AccessDestination;
  /** `segments[0]` from expo-router. */
  currentRoute: GateRoute;
}

/**
 * Where the root gate in `app/_layout.tsx` sends the user, or null to stay.
 * Mirrors the current effect exactly; `alarmStopPath.test.mjs` records the
 * required alarm-safety behaviour against it.
 */
export function resolveGateRedirect({
  devSkipGates,
  accessDestination,
  currentRoute,
}: GateRouteInput): GateRedirect {
  if (devSkipGates) {
    const inTabs = currentRoute === "(tabs)";
    const inAlarmRinging = currentRoute === "alarm-ringing";
    return !inTabs && !inAlarmRinging ? "/(tabs)" : null;
  }

  if (accessDestination === "loading") return null;

  const inOnboarding = currentRoute === "onboarding";
  const inPaywall = currentRoute === "paywall";

  if (accessDestination === "onboarding") {
    return inOnboarding ? null : "/onboarding";
  }

  if (accessDestination === "tabs") {
    return inOnboarding || inPaywall ? "/(tabs)" : null;
  }

  return inPaywall ? null : "/paywall";
}

/**
 * Whether the root gate draws its full-screen loading/paywall overlay on top
 * of the Stack. The overlay covers whatever screen is mounted underneath.
 */
export function shouldShowGateOverlay({
  devSkipGates,
  accessDestination,
  currentRoute,
}: GateRouteInput): boolean {
  if (devSkipGates) return false;
  return accessDestination === "loading" ||
    (accessDestination === "paywall" && currentRoute !== "paywall");
}
