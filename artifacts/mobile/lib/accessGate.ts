/**
 * RevenueCat readiness and onboarding-completion helpers. The routing decision that used to live
 * here (`resolveAccessDestination`) moved into the access switch, lib/access.ts (BW-G2-09). The
 * billing helpers below only run when the switch turns premium on (`isBillingActive`).
 */
import { isFreeTrialActive } from "./access.ts";

export type RevenueCatInitializationStatus =
  | "idle"
  | "initializing"
  | "ready"
  | "failed";

export type OnboardingCompletionStatus = "idle" | "running" | "failed";
export type RevenueCatIdentityStatus = "syncing" | "ready" | "failed";

export interface SubscriptionReadiness {
  initializationStatus: RevenueCatInitializationStatus;
  hasCustomerInfo: boolean;
  customerInfoIsError: boolean;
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

// The route-based gate (`resolveGateRedirect`, `shouldShowGateOverlay`) was
// replaced in BW-G2-03 by lib/rootGate.ts on the navigation contract's
// `resolveRootLayer`, which checks the alarm flow before access.
