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
import { resolveRootLayer } from "./contracts/navigation.ts";
import { accessStateFor, planRootGate } from "./rootGate.ts";
import { planSlideToStop } from "./alarmStopPath.ts";

// The legacy access decisions (resolveAccessDestination) and routes.
const DESTINATIONS = ["loading", "onboarding", "paywall", "tabs"];
const ROUTES = ["(tabs)", "onboarding", "paywall", "alarm-ringing", undefined];

/**
 * The root layout's plan (app/_layout.tsx), rewritten in BW-G2-03 on the
 * navigation contract's resolveRootLayer. `alarmFlow` is the alarm session
 * store: the ringing screen registers it when it mounts, so "alarm-ringing is
 * on screen" means a flow of at least `ringing`.
 */
function plan(accessDestination, currentRoute, { devSkipGates = false, alarmFlow } = {}) {
  const flow = alarmFlow ?? (currentRoute === "alarm-ringing" ? "ringing" : "none");
  const decision = resolveRootLayer({ alarmFlow: flow, access: accessStateFor(accessDestination, devSkipGates) });
  return planRootGate({ decision, currentRoute });
}

// ── Gate behaviour for ordinary screens (unchanged by the rewrite) ──────────

test("gate: development builds skip gates but never leave the ringing screen", () => {
  for (const destination of DESTINATIONS) {
    const dev = { devSkipGates: true };
    assert.equal(plan(destination, "alarm-ringing", dev).redirect, null);
    assert.equal(plan(destination, "(tabs)", dev).redirect, null);
    assert.equal(plan(destination, "onboarding", dev).redirect, "/(tabs)");
    assert.equal(plan(destination, "alarm-ringing", dev).overlay, "none");
  }
});

test("gate: release builds route normal screens as before", () => {
  assert.equal(plan("loading", "(tabs)").redirect, null);
  assert.equal(plan("onboarding", "(tabs)").redirect, "/onboarding");
  assert.equal(plan("onboarding", "onboarding").redirect, null);
  assert.equal(plan("tabs", "paywall").redirect, "/(tabs)");
  assert.equal(plan("tabs", "onboarding").redirect, "/(tabs)");
  assert.equal(plan("tabs", "(tabs)").redirect, null);
  assert.equal(plan("paywall", "(tabs)").redirect, "/paywall");
  assert.equal(plan("paywall", "paywall").redirect, null);
  assert.equal(plan("loading", "(tabs)").overlay, "loading");
  assert.equal(plan("paywall", "(tabs)").overlay, "cover");
  assert.equal(plan("paywall", "paywall").overlay, "none");
  assert.equal(plan("tabs", "(tabs)").overlay, "none");
});

test("gate: an entitled user is never moved off the ringing screen", () => {
  assert.equal(plan("tabs", "alarm-ringing").redirect, null);
  assert.equal(plan("loading", "alarm-ringing").redirect, null);
});

// ── Required gate behaviour (fixed in G2 by the resolveRootLayer root) ──────

test("gate: never redirects away from alarm-ringing, whatever the access state", () => {
  // Was the Android paywall trap: release builds replaced the ringing screen
  // with /paywall or /onboarding while AlarmService kept ringing.
  for (const destination of DESTINATIONS) {
    for (const alarmFlow of ["ringing", "afterStop"]) {
      for (const route of ROUTES) {
        assert.equal(
          plan(destination, route, { alarmFlow }).redirect,
          null,
          `access '${destination}' must not redirect while the alarm flow is '${alarmFlow}' (route ${route})`,
        );
      }
    }
    // Even before the session reaches the store, the ringing screen is not moved.
    assert.equal(plan(destination, "alarm-ringing", { alarmFlow: "none" }).redirect, null);
  }
});

test("gate: never draws the loading or paywall overlay over alarm-ringing", () => {
  for (const destination of DESTINATIONS) {
    for (const alarmFlow of ["ringing", "afterStop"]) {
      for (const route of ROUTES) {
        assert.equal(
          plan(destination, route, { alarmFlow }).overlay,
          "none",
          `access '${destination}' must not cover the alarm (flow '${alarmFlow}', route ${route})`,
        );
      }
    }
    assert.equal(plan(destination, "alarm-ringing", { alarmFlow: "none" }).overlay, "none");
  }
});

test("gate: a ringing alarm off its screen is opened above every gate", () => {
  for (const destination of DESTINATIONS) {
    for (const route of ["(tabs)", "onboarding", "paywall", undefined]) {
      assert.equal(plan(destination, route, { alarmFlow: "ringing" }).showAlarm, true);
    }
  }
});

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
