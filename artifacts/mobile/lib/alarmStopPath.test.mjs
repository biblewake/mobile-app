// Stop-path safety tests (BW-G0-04).
//
// Rule (EXECUTION_PLAN §4.2, D-003): a ringing alarm can always be stopped,
// whether offline, logged out, on an expired subscription or with the
// microphone denied. Paywalls and onboarding never sit in front of a ringing
// alarm.
//
// Tests marked `todo` describe the REQUIRED behaviour and fail against the
// current app. They are known failures, kept visible but not blocking CI, so
// the rebuilt alarm (G2) has to turn them green. When a fix lands, delete the
// `todo` option so the test becomes a hard requirement.
import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveGateRedirect,
  shouldShowGateOverlay,
} from "./accessGate.ts";
import { planSlideToStop } from "./alarmStopPath.ts";

const DESTINATIONS = ["loading", "onboarding", "paywall", "tabs"];
const ROUTES = ["(tabs)", "onboarding", "paywall", "alarm-ringing", undefined];

function gate(accessDestination, currentRoute, devSkipGates = false) {
  return { devSkipGates, accessDestination, currentRoute };
}

// ── Current gate behaviour (guards the extraction from app/_layout.tsx) ─────

test("gate: development builds skip gates but never leave the ringing screen", () => {
  for (const destination of DESTINATIONS) {
    assert.equal(resolveGateRedirect(gate(destination, "alarm-ringing", true)), null);
    assert.equal(resolveGateRedirect(gate(destination, "(tabs)", true)), null);
    assert.equal(resolveGateRedirect(gate(destination, "onboarding", true)), "/(tabs)");
    assert.equal(shouldShowGateOverlay(gate(destination, "alarm-ringing", true)), false);
  }
});

test("gate: release builds route normal screens as before", () => {
  assert.equal(resolveGateRedirect(gate("loading", "(tabs)")), null);
  assert.equal(resolveGateRedirect(gate("onboarding", "(tabs)")), "/onboarding");
  assert.equal(resolveGateRedirect(gate("onboarding", "onboarding")), null);
  assert.equal(resolveGateRedirect(gate("tabs", "paywall")), "/(tabs)");
  assert.equal(resolveGateRedirect(gate("tabs", "onboarding")), "/(tabs)");
  assert.equal(resolveGateRedirect(gate("tabs", "(tabs)")), null);
  assert.equal(resolveGateRedirect(gate("paywall", "(tabs)")), "/paywall");
  assert.equal(resolveGateRedirect(gate("paywall", "paywall")), null);
  assert.equal(shouldShowGateOverlay(gate("loading", "(tabs)")), true);
  assert.equal(shouldShowGateOverlay(gate("paywall", "(tabs)")), true);
  assert.equal(shouldShowGateOverlay(gate("paywall", "paywall")), false);
  assert.equal(shouldShowGateOverlay(gate("tabs", "(tabs)")), false);
});

test("gate: an entitled user is never moved off the ringing screen", () => {
  assert.equal(resolveGateRedirect(gate("tabs", "alarm-ringing")), null);
  assert.equal(resolveGateRedirect(gate("loading", "alarm-ringing")), null);
});

// ── Required gate behaviour (known failures in the current app) ─────────────

test(
  "gate: never redirects away from alarm-ringing, whatever the access state",
  {
    todo:
      "KNOWN FAILURE (Android paywall trap): release builds call " +
      "router.replace('/paywall') when access resolves to 'paywall' (expired " +
      "subscription or trial, RevenueCat failure) and router.replace('/onboarding') " +
      "when it resolves to 'onboarding' (signed out), even while alarm-ringing is " +
      "on screen. The ringing screen is replaced and AlarmService keeps ringing. " +
      "Fix in G2: exempt alarm-ringing in resolveGateRedirect.",
  },
  () => {
    for (const destination of DESTINATIONS) {
      assert.equal(
        resolveGateRedirect(gate(destination, "alarm-ringing")),
        null,
        `access '${destination}' must not redirect away from alarm-ringing`,
      );
    }
  },
);

test(
  "gate: never draws the loading or paywall overlay over alarm-ringing",
  {
    todo:
      "KNOWN FAILURE: the full-screen gate overlay in app/_layout.tsx is drawn " +
      "whenever access is 'loading' (for example RevenueCat or the trial check " +
      "waiting on a network that is not there) or 'paywall', on top of whatever " +
      "screen is mounted, so it covers the slide-to-stop control. Fix in G2: " +
      "skip the overlay while alarm-ringing is on screen.",
  },
  () => {
    for (const destination of DESTINATIONS) {
      assert.equal(
        shouldShowGateOverlay(gate(destination, "alarm-ringing")),
        false,
        `access '${destination}' must not cover alarm-ringing`,
      );
    }
  },
);

// ── Current slide-to-stop behaviour ─────────────────────────────────────────

test("slide-to-stop: with the alarm loaded and no checks, ringing stops before the recital", () => {
  assert.deepEqual(planSlideToStop({ alarmLoaded: true, checksCount: 0 }), {
    proceed: true,
    stopRingingNow: true,
    nextPhase: "recital",
  });
});

test("slide-to-stop: with wake-up checks, the checks run next", () => {
  assert.deepEqual(planSlideToStop({ alarmLoaded: true, checksCount: 2 }), {
    proceed: true,
    stopRingingNow: false,
    nextPhase: "checks",
  });
});

// ── Required slide-to-stop behaviour (known failure in the current app) ─────

test(
  "slide-to-stop: stops the ringing when alarms are empty after an offline cold start",
  {
    todo:
      "KNOWN FAILURE (Android offline cold start): for a signed-in user " +
      "AlarmContext loads alarms from Supabase only; offline the fetch fails " +
      "and `alarms` stays [] (the AsyncStorage alarm cache is not read, and is " +
      "then overwritten with []). " +
      "beginChallenge then hits `if (!alarm) return;`, so the slide is ignored, " +
      "the slider has already faded out, and AlarmService keeps ringing. " +
      "Fix in G2: stop the native ringing without needing the alarm record " +
      "(and keep an offline alarm cache).",
  },
  () => {
    const plan = planSlideToStop({ alarmLoaded: false, checksCount: 0 });
    assert.equal(plan.proceed, true, "the slide must not be ignored");
    assert.equal(plan.stopRingingNow, true, "the ringing must stop");
  },
);

test("slide-to-stop: every completed slide either stops the ringing or moves on", () => {
  // Holds today for every loaded alarm; the unloaded case is the todo above.
  for (const checksCount of [0, 1, 3]) {
    const plan = planSlideToStop({ alarmLoaded: true, checksCount });
    assert.equal(plan.proceed, true);
    assert.ok(plan.stopRingingNow || plan.nextPhase !== "ringing");
  }
});
