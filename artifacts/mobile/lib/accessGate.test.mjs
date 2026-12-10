import test from "node:test";
import assert from "node:assert/strict";
import {
  canStartOnboardingCompletion,
  isBillingAccessLoading,
  hasVerifiedPaywallForIdentity,
  isRevenueCatIdentityAccessLoading,
  isSubscriptionAccessLoading,
  onboardingCompletionStatusAfterAttempt,
  shouldCheckSubscription,
} from "./accessGate.ts";
import { isFreeTrialActive, resolveAppAccess } from "./access.ts";

// The routing cases below are the access switch's premium mode (lib/access.ts), dormant while
// everything is free (D-011). The all-free cases and the cross-mode guarantees are in
// lib/access.test.mjs.
const premium = (input) => resolveAppAccess(input, "premium");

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
  assert.equal(premium(baseGate), "paywall");
});

test("subscribed cold launches and seeded purchase or restore results enter tabs", () => {
  assert.equal(
    premium({ ...baseGate, isSubscribed: true }),
    "tabs",
  );
});

test("unresolved subscriptions never expose the paywall", () => {
  assert.equal(
    premium({ ...baseGate, subscriptionLoading: true }),
    "loading",
  );
});

test("session restoration never exposes the paywall", () => {
  assert.equal(
    premium({
      ...baseGate,
      authLoading: true,
      hasUser: false,
    }),
    "loading",
  );
});

test("Android incomplete onboarding waits for session restoration before rendering", () => {
  assert.equal(
    premium({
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
    premium({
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
    assert.equal(premium({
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
    premium({ ...baseGate, isAnonymous: true }),
    "paywall",
  );
});

test("free access opens Home on either platform without RevenueCat readiness", () => {
  for (const enforceAccountScopedAccess of [true, false]) {
    for (const isAnonymous of [true, false]) {
      assert.equal(premium({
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
  assert.equal(premium({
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

test("verified paywall results are account-scoped and cannot bypass onboarding", () => {
  const base = {
    onboardingComplete: true,
    authLoading: false,
    freeTrialLoading: false,
    freeTrialError: false,
    freeTrialEndsAt: "2026-10-20T12:00:00Z",
    verifiedPaywallIdentityKey: null,
    desiredIdentityKey: "user-a",
  };
  assert.equal(hasVerifiedPaywallForIdentity(base), false);
  assert.equal(
    hasVerifiedPaywallForIdentity({
      ...base,
      verifiedPaywallIdentityKey: "user-a",
    }),
    true,
  );
  assert.equal(
    hasVerifiedPaywallForIdentity({
      ...base,
      verifiedPaywallIdentityKey: "user-a",
      desiredIdentityKey: "user-b",
    }),
    false,
  );
  assert.equal(
    hasVerifiedPaywallForIdentity({
      ...base,
      onboardingComplete: false,
      verifiedPaywallIdentityKey: "user-a",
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
    premium({
      ...baseGate,
      reviewAccessDecisionLoading: true,
    }),
    "loading",
  );
  assert.equal(
    premium({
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
    premium(inputWithUnrelatedOfferingsState),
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
