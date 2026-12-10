// The onboarding analytics events (BW-G2-07) against the events contract.
import test from "node:test";
import assert from "node:assert/strict";

import { EVENTS, FORBIDDEN_PROPERTY_NAMES } from "../contracts/events.ts";
import { ONBOARDING_STEPS } from "../contracts/navigation.ts";
import { onboardingCompletedEvent, onboardingStepSlug, stepCompletedEvent } from "./events.ts";

function assertMatchesContract(event) {
  const def = EVENTS[event.name];
  assert.ok(def, `${event.name} is in the dictionary`);
  assert.equal(def.owner, "A5");
  assert.equal(def.source, "client");
  assert.deepEqual(Object.keys(event.properties).sort(), Object.keys(def.properties).sort());
  for (const [key, value] of Object.entries(event.properties)) {
    assert.equal(typeof value, def.properties[key], key);
    assert.ok(!FORBIDDEN_PROPERTY_NAMES.includes(key), key);
  }
}

test("every step's event matches the contract, with its slug and place in the order", () => {
  ONBOARDING_STEPS.forEach((step, i) => {
    const event = stepCompletedEvent(step);
    assertMatchesContract(event);
    assert.equal(event.properties.step_index, i);
    assert.match(event.properties.step, /^[a-z]+(-[a-z]+)*$/);
  });
  assert.equal(onboardingStepSlug("onboarding.nameCompanion"), "name-companion");
  assert.equal(onboardingStepSlug("onboarding.alarmPermission"), "alarm-permission");
});

test("onboarding_completed counts distinct skipped steps", () => {
  assertMatchesContract(onboardingCompletedEvent([]));
  assert.equal(onboardingCompletedEvent([]).properties.skipped_steps, 0);
  assert.equal(
    onboardingCompletedEvent(["onboarding.yourName", "onboarding.alarm", "onboarding.yourName"]).properties.skipped_steps,
    2,
  );
});
