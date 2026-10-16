import test from "node:test";
import assert from "node:assert/strict";
import {
  canStartOnboardingCompletion,
  isBillingAccessLoading,
  isFreeTrialActive,
  isManualBillingEnabledForIdentity,
  isRevenueCatIdentityAccessLoading,
  isSubscriptionAccessLoading,
  onboardingCompletionStatusAfterAttempt,
  resolveAccessDestination,
  shouldCheckSubscription,
} from "./accessGate.ts";

const baseGate = {
  onboardingComplete: true,
  authLoading: false,
  freeTrialLoading: false,
  freeTrialActive: false,
  hasUser: true,
  isGuest: false,
  isAnonymous: false,
  reviewAccessDecisionLoading: false,
  hasAndroidReviewAccess: false,
  subscriptionLoading: false,
  isSubscribed: false,
  enforceAccountScopedAccess: true,
};

test("keeps access loading throughout the RevenueCat pre-configure window", () => {
  assert.equal(
    isSubscriptionAccessLoading({
      initializationStatus: "idle",
      hasCustomerInfo: false,
      customerInfoIsError: false,
    }),
    true,
  );
  assert.equal(
    isSubscriptionAccessLoading({
      initializationStatus: "initializing",
      hasCustomerInfo: false,
      customerInfoIsError: false,
    }),
    true,
  );
});

test("waits for CustomerInfo after successful configuration", () => {
  assert.equal(
    isSubscriptionAccessLoading({
      initializationStatus: "ready",
      hasCustomerInfo: false,
      customerInfoIsError: false,
    }),
    true,
  );
  assert.equal(
    isSubscriptionAccessLoading({
      initializationStatus: "ready",
      hasCustomerInfo: true,
      customerInfoIsError: false,
    }),
    false,
  );
});

test("terminal initialization and CustomerInfo failures fail closed", () => {
  assert.equal(
    isSubscriptionAccessLoading({
      initializationStatus: "failed",
      hasCustomerInfo: false,
      customerInfoIsError: false,
    }),
    false,
  );
  assert.equal(
    isSubscriptionAccessLoading({
      initializationStatus: "ready",
      hasCustomerInfo: false,
      customerInfoIsError: true,
    }),
    false,
  );
  assert.equal(resolveAccessDestination(baseGate), "paywall");
});

test("subscribed cold launches and seeded purchase or restore results enter tabs", () => {
  assert.equal(
    resolveAccessDestination({ ...baseGate, isSubscribed: true }),
    "tabs",
  );
});

test("unresolved subscriptions never expose the paywall", () => {
  assert.equal(
    resolveAccessDestination({ ...baseGate, subscriptionLoading: true }),
    "loading",
  );
});

test("session restoration never exposes the paywall", () => {
  assert.equal(
    resolveAccessDestination({
      ...baseGate,
      authLoading: true,
      hasUser: false,
    }),
    "loading",
  );
});

test("Android incomplete onboarding waits for session restoration before rendering", () => {
  assert.equal(
    resolveAccessDestination({
      ...baseGate,
      onboardingComplete: false,
      authLoading: true,
      hasUser: false,
    }),
    "loading",
  );
});

test("iOS keeps the previous incomplete-onboarding routing behavior", () => {
  assert.equal(
    resolveAccessDestination({
      ...baseGate,
      onboardingComplete: false,
      authLoading: true,
      hasUser: false,
      enforceAccountScopedAccess: false,
    }),
    "onboarding",
  );
});

test("onboarding never waits for a RevenueCat subscription lookup", () => {
  for (const enforceAccountScopedAccess of [true, false]) {
    assert.equal(resolveAccessDestination({
      ...baseGate,
      enforceAccountScopedAccess,
      onboardingComplete: false,
      subscriptionLoading: true,
    }), "onboarding");
  }
});

test("account access stays loading while RevenueCat switches users", () => {
  assert.equal(
    isRevenueCatIdentityAccessLoading({
      initializationStatus: "ready",
      authLoading: false,
      identityStatus: "syncing",
    }),
    true,
  );
  assert.equal(
    isRevenueCatIdentityAccessLoading({
      initializationStatus: "ready",
      authLoading: false,
      identityStatus: "ready",
    }),
    false,
  );
});

test("a failed RevenueCat identity switch is terminal so access can fail closed", () => {
  assert.equal(
    isRevenueCatIdentityAccessLoading({
      initializationStatus: "ready",
      authLoading: false,
      identityStatus: "failed",
    }),
    false,
  );
});

test("anonymous accounts also receive a hard paywall after free access ends", () => {
  assert.equal(
    resolveAccessDestination({ ...baseGate, isAnonymous: true }),
    "paywall",
  );
});

test("free access opens Home on either platform without RevenueCat readiness", () => {
  for (const enforceAccountScopedAccess of [true, false]) {
    for (const isAnonymous of [true, false]) {
      assert.equal(resolveAccessDestination({
        ...baseGate,
        enforceAccountScopedAccess,
        isAnonymous,
        freeTrialActive: true,
        subscriptionLoading: true,
      }), "tabs");
    }
  }
});

test("unknown trial status blocks content instead of granting unlimited access", () => {
  assert.equal(resolveAccessDestination({
    ...baseGate,
    freeTrialLoading: true,
  }), "loading");
});

test("seven full days are allowed, with a hard boundary at the exact end time", () => {
  const start = Date.parse("2026-10-13T12:00:00Z");
  const end = new Date(start + 7 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(isFreeTrialActive(end, start), true);
  assert.equal(isFreeTrialActive(end, Date.parse(end) - 1), true);
  assert.equal(isFreeTrialActive(end, Date.parse(end)), false);
  assert.equal(isFreeTrialActive(null, start), false);
  assert.equal(isFreeTrialActive("invalid", start), false);
});

test("RevenueCat stays inactive through onboarding and active free access", () => {
  const status = {
    onboardingComplete: true,
    authLoading: false,
    freeTrialLoading: false,
    freeTrialError: false,
    freeTrialEndsAt: "2026-10-20T12:00:00Z",
    now: Date.parse("2026-10-13T12:00:00Z"),
  };
  assert.equal(shouldCheckSubscription(status), false);
  assert.equal(shouldCheckSubscription({ ...status, onboardingComplete: false, freeTrialEndsAt: null }), false);
  assert.equal(shouldCheckSubscription({ ...status, freeTrialLoading: true }), false);
  assert.equal(shouldCheckSubscription({ ...status, freeTrialError: true, freeTrialEndsAt: null }), false);
  assert.equal(shouldCheckSubscription({ ...status, now: Date.parse(status.freeTrialEndsAt) }), true);
});

test("manual billing activates only for the completed user's explicit paywall flow", () => {
  const base = {
    onboardingComplete: true,
    authLoading: false,
    freeTrialLoading: false,
    freeTrialError: false,
    freeTrialEndsAt: "2026-10-20T12:00:00Z",
    manualBillingIdentityKey: null,
    desiredIdentityKey: "user-a",
  };
  assert.equal(isManualBillingEnabledForIdentity(base), false);
  assert.equal(
    isManualBillingEnabledForIdentity({
      ...base,
      manualBillingIdentityKey: "user-a",
    }),
    true,
  );
  assert.equal(
    isManualBillingEnabledForIdentity({
      ...base,
      manualBillingIdentityKey: "user-a",
      desiredIdentityKey: "user-b",
    }),
    false,
  );
  assert.equal(
    isManualBillingEnabledForIdentity({
      ...base,
      onboardingComplete: false,
      manualBillingIdentityKey: "user-a",
    }),
    false,
  );
});

test("Android identity failures settle to a retryable paywall, while iOS keeps its existing readiness rule", () => {
  const readiness = {
    initializationStatus: "ready",
    hasCustomerInfo: false,
    customerInfoIsError: false,
    enforceAccountScopedAccess: true,
    authLoading: false,
    identityStatus: "failed",
    identityMatchesDesired: false,
  };
  assert.equal(isBillingAccessLoading(readiness), false);
  assert.equal(isBillingAccessLoading({ ...readiness, identityStatus: "syncing" }), true);
  assert.equal(isBillingAccessLoading({ ...readiness, enforceAccountScopedAccess: false }), true);
});

test("Android review access waits for its decision and then bypasses paywall", () => {
  assert.equal(
    resolveAccessDestination({
      ...baseGate,
      reviewAccessDecisionLoading: true,
    }),
    "loading",
  );
  assert.equal(
    resolveAccessDestination({
      ...baseGate,
      hasAndroidReviewAccess: true,
    }),
    "tabs",
  );
});

test("offerings state cannot affect access routing", () => {
  const inputWithUnrelatedOfferingsState = {
    ...baseGate,
    isSubscribed: true,
    offeringsLoading: true,
  };
  assert.equal(
    resolveAccessDestination(inputWithUnrelatedOfferingsState),
    "tabs",
  );
});

test("a failed entitled-user completion attempt can be retried", () => {
  let status = "idle";
  assert.equal(canStartOnboardingCompletion(status), true);

  status = "running";
  assert.equal(canStartOnboardingCompletion(status), false);

  status = onboardingCompletionStatusAfterAttempt(false);
  assert.equal(status, "failed");
  assert.equal(canStartOnboardingCompletion(status), true);
});
