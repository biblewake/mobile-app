// The root layout's gate plan on resolveRootLayer (BW-G2-03,
// docs/contracts/navigation.md §3.4). The alarm-safety cases are in
// alarmStopPath.test.mjs; these cover the whole table.
import test from "node:test";
import assert from "node:assert/strict";

import { resolveRootLayer } from "./contracts/navigation.ts";
import { accessStateFor, isAlarmRoute, planRootGate } from "./rootGate.ts";

const ACCESS_STATES = ["loading", "onboarding", "signIn", "paywall", "open"];
const ROUTES = ["(tabs)", "onboarding", "paywall", "alarm-ringing", "alarm", "dev", undefined];

test("legacy access decisions map to the contract's access states", () => {
  assert.equal(accessStateFor("loading", false), "loading");
  assert.equal(accessStateFor("onboarding", false), "onboarding");
  assert.equal(accessStateFor("paywall", false), "paywall");
  assert.equal(accessStateFor("tabs", false), "open");
  for (const d of ["loading", "onboarding", "paywall", "tabs"]) assert.equal(accessStateFor(d, true), "open");
});

test("the alarm flow outranks every access state and route", () => {
  for (const access of ACCESS_STATES) {
    for (const alarmFlow of ["ringing", "afterStop"]) {
      for (const currentRoute of ROUTES) {
        const plan = planRootGate({ decision: resolveRootLayer({ alarmFlow, access }), currentRoute });
        assert.deepEqual(plan, { showAlarm: true, redirect: null, overlay: "none" });
      }
    }
  }
});

test("with no alarm, each gate either draws the loading view or sends the app to its screen", () => {
  const at = (access, currentRoute) =>
    planRootGate({ decision: resolveRootLayer({ alarmFlow: "none", access }), currentRoute });
  assert.deepEqual(at("loading", "(tabs)"), { showAlarm: false, redirect: null, overlay: "loading" });
  assert.deepEqual(at("onboarding", "(tabs)"), { showAlarm: false, redirect: "/onboarding", overlay: "none" });
  assert.deepEqual(at("signIn", "(tabs)"), { showAlarm: false, redirect: "/onboarding", overlay: "none" });
  assert.deepEqual(at("signIn", "onboarding"), { showAlarm: false, redirect: null, overlay: "none" });
  assert.deepEqual(at("paywall", "(tabs)"), { showAlarm: false, redirect: "/paywall", overlay: "cover" });
  assert.deepEqual(at("open", "onboarding"), { showAlarm: false, redirect: "/(tabs)", overlay: "none" });
  assert.deepEqual(at("open", "paywall"), { showAlarm: false, redirect: "/(tabs)", overlay: "none" });
  assert.deepEqual(at("open", "(tabs)"), { showAlarm: false, redirect: null, overlay: "none" });
  assert.deepEqual(at("open", "dev"), { showAlarm: false, redirect: null, overlay: "none" });
});

test("an alarm route on top is never redirected or covered, even before its session registers", () => {
  for (const access of ACCESS_STATES) {
    for (const route of ["alarm-ringing", "alarm"]) {
      const plan = planRootGate({ decision: resolveRootLayer({ alarmFlow: "none", access }), currentRoute: route });
      assert.equal(plan.redirect, null);
      assert.equal(plan.overlay, "none");
    }
  }
  assert.equal(isAlarmRoute("alarm-ringing"), true);
  assert.equal(isAlarmRoute("(tabs)"), false);
});
