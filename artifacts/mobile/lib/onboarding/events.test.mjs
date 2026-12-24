// The onboarding analytics events (BW-G2-07) against the events contract.
import test from "node:test";
import assert from "node:assert/strict";

import { EVENTS, FORBIDDEN_PROPERTY_NAMES } from "../contracts/events.ts";
import { onboardingCompletedEvent, STEP_SLUGS, stepCompletedEvent, stepSlug } from "./events.ts";
import { AFTER_INTRO } from "./journey.ts";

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

test("every screen after the intro has a slug, and every event matches the contract", () => {
  for (const key of AFTER_INTRO) assert.ok(stepSlug(parseInt(key, 10)), key);
  assert.equal(new Set(STEP_SLUGS).size, STEP_SLUGS.length);
  STEP_SLUGS.forEach((slug, i) => {
    const event = stepCompletedEvent(slug);
    assertMatchesContract(event);
    assert.equal(event.properties.step_index, i);
    assert.match(event.properties.step, /^[a-z]+(-[a-z]+)*$/);
  });
  assert.equal(stepSlug("notAlone"), "not-alone");
  assert.equal(stepSlug(20), null, "a page only old drafts have");
});

test("onboarding_completed counts distinct skipped steps", () => {
  assertMatchesContract(onboardingCompletedEvent([]));
  assert.equal(onboardingCompletedEvent([]).properties.skipped_steps, 0);
  assert.equal(
    onboardingCompletedEvent(["page.verse", "intro.needs", "page.verse"]).properties.skipped_steps,
    2,
  );
});
