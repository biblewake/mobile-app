import test from "node:test";
import assert from "node:assert/strict";
import {
  canStartOnboardingCompletion,
  isSubscriptionAccessLoading,
  onboardingCompletionStatusAfterAttempt,
  resolveAccessDestination,
} from "./accessGate.ts";

const baseGate = {
  onboardingComplete: true,
  authLoading: false,
  hasUser: true,
  isGuest: false,
  isAnonymous: false,
  reviewAccessDecisionLoading: false,
  hasAndroidReviewAccess: false,
  subscriptionLoading: false,
  isSubscribed: false,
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
  assert.equal(
    resolveAccessDestination(baseGate),
    "paywall",
  );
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
    resolveAccessDestination({ ...baseGate, authLoading: true, hasUser: false }),
    "loading",
  );
});

test("incomplete onboarding routes immediately without waiting for auth", () => {
  assert.equal(
    resolveAccessDestination({
      ...baseGate,
      onboardingComplete: false,
      authLoading: true,
      hasUser: false,
    }),
    "onboarding",
  );
});

test("anonymous unsubscribed users return to onboarding", () => {
  assert.equal(
    resolveAccessDestination({ ...baseGate, isAnonymous: true }),
    "onboarding",
  );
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
  assert.equal(resolveAccessDestination(inputWithUnrelatedOfferingsState), "tabs");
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