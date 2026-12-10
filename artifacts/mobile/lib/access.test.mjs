// The access switch (lib/access.ts, BW-G2-09, D-011): acceptance cases.
//
// They replace the legacy gate's routing scenarios (REPO_INVENTORY: accessGate, freeAccess,
// remotePaywall) in the switch's terms:
// - "the paywall never appears while access is loading", in both modes
// - "fail closed": with premium on, the app opens only on a verified grant
// - everything free today: no billing input can hold the app on a spinner or show a paywall
// - the alarm layer never consults access (behaviour and imports)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACCESS_MODE,
  hasFullAccess,
  isBillingActive,
  resolveAppAccess,
} from "./access.ts";
import { resolveRootLayer } from "./contracts/navigation.ts";
import { accessStateFor, planRootGate } from "./rootGate.ts";

const MODES = ["all_free", "premium"];
const BOOLEAN_KEYS = [
  "authLoading",
  "hasUser",
  "isGuest",
  "isAnonymous",
  "freeTrialLoading",
  "freeTrialActive",
  "reviewAccessDecisionLoading",
  "hasAndroidReviewAccess",
  "subscriptionLoading",
  "isSubscribed",
  "enforceAccountScopedAccess",
];
const BILLING_KEYS = [
  "freeTrialLoading",
  "freeTrialActive",
  "reviewAccessDecisionLoading",
  "hasAndroidReviewAccess",
  "subscriptionLoading",
  "isSubscribed",
];
const BILLING_LOADING_KEYS = ["freeTrialLoading", "reviewAccessDecisionLoading", "subscriptionLoading"];
const GRANT_KEYS = ["freeTrialActive", "hasAndroidReviewAccess", "isSubscribed"];

/** Every input the gate can see: 3 onboarding states x 2^11 flags. */
function* allInputs() {
  for (const onboardingComplete of [null, false, true]) {
    for (let bits = 0; bits < 2 ** BOOLEAN_KEYS.length; bits++) {
      const input = { onboardingComplete };
      BOOLEAN_KEYS.forEach((key, i) => { input[key] = Boolean(bits & (1 << i)); });
      yield input;
    }
  }
}

const settledSignedIn = {
  onboardingComplete: true,
  authLoading: false,
  hasUser: true,
  isGuest: false,
  isAnonymous: false,
  freeTrialLoading: false,
  freeTrialActive: false,
  reviewAccessDecisionLoading: false,
  hasAndroidReviewAccess: false,
  subscriptionLoading: false,
  isSubscribed: false,
  enforceAccountScopedAccess: true,
};

// ── The switch ───────────────────────────────────────────────────────────────

test("D-011: the switch is set to everything free, and billing is off", () => {
  assert.equal(ACCESS_MODE, "all_free");
  assert.equal(isBillingActive(), false);
  assert.equal(isBillingActive("premium"), true);
  const none = { isSubscribed: false, freeTrialActive: false, reviewAccess: false };
  assert.equal(hasFullAccess(none), true);
  assert.equal(hasFullAccess(none, "premium"), false);
  for (const key of ["isSubscribed", "freeTrialActive", "reviewAccess"]) {
    assert.equal(hasFullAccess({ ...none, [key]: true }, "premium"), true, key);
  }
});

test("the default mode is the switch's: resolveAppAccess() matches resolveAppAccess(x, ACCESS_MODE)", () => {
  for (const input of allInputs()) {
    assert.equal(resolveAppAccess(input), resolveAppAccess(input, ACCESS_MODE));
  }
});

// ── Everything free ─────────────────────────────────────────────────────────

test("everything free: the paywall is never the answer, for any input", () => {
  for (const input of allInputs()) {
    assert.notEqual(resolveAppAccess(input, "all_free"), "paywall", JSON.stringify(input));
  }
});

test("everything free: no billing input changes the answer (a spinner can't come from billing)", () => {
  for (const input of allInputs()) {
    const noBilling = { ...input };
    for (const key of BILLING_KEYS) noBilling[key] = false;
    assert.equal(resolveAppAccess(input, "all_free"), resolveAppAccess(noBilling, "all_free"), JSON.stringify(input));
  }
});

test("everything free: onboarding, then the app; it waits only for the local flag and the session", () => {
  const at = (over) => resolveAppAccess({ ...settledSignedIn, ...over }, "all_free");
  assert.equal(at({ onboardingComplete: null }), "loading");
  assert.equal(at({ onboardingComplete: false }), "onboarding");
  assert.equal(at({ onboardingComplete: false, authLoading: true }), "onboarding");
  assert.equal(at({ authLoading: true }), "loading");
  assert.equal(at({ hasUser: false, isGuest: false }), "onboarding");
  assert.equal(at({}), "tabs");
  assert.equal(at({ hasUser: false, isGuest: true }), "tabs");
  assert.equal(at({ isAnonymous: true }), "tabs");
  // Expired trial, no subscription, every billing check still pending: still the app.
  assert.equal(at({ freeTrialLoading: true, subscriptionLoading: true, reviewAccessDecisionLoading: true }), "tabs");
});

// ── "The paywall never appears while access is loading" (both modes) ─────────

test("the paywall never appears while any access check is still loading, in either mode", () => {
  for (const mode of MODES) {
    for (const input of allInputs()) {
      const anyLoading = input.onboardingComplete === null || input.authLoading ||
        BILLING_LOADING_KEYS.some((key) => input[key]);
      if (!anyLoading) continue;
      assert.notEqual(resolveAppAccess(input, mode), "paywall", `${mode} ${JSON.stringify(input)}`);
    }
  }
});

// ── "Fail closed" (premium) ─────────────────────────────────────────────────

test("premium fails closed: the app opens only on a verified trial, review grant or subscription", () => {
  for (const input of allInputs()) {
    if (resolveAppAccess(input, "premium") !== "tabs") continue;
    assert.ok(input.onboardingComplete === true && !input.authLoading, JSON.stringify(input));
    assert.ok(GRANT_KEYS.some((key) => input[key]), JSON.stringify(input));
  }
});

test("premium fails closed: an unknown trial (still loading, or errored with no date) holds on loading, not the app", () => {
  // app/_layout.tsx passes freeTrialLoading for "loading, or errored with no cached end date".
  assert.equal(resolveAppAccess({ ...settledSignedIn, freeTrialLoading: true }, "premium"), "loading");
  assert.equal(resolveAppAccess({ ...settledSignedIn, subscriptionLoading: true }, "premium"), "loading");
  assert.equal(resolveAppAccess({ ...settledSignedIn, reviewAccessDecisionLoading: true }, "premium"), "loading");
  // Settled with no grant: the paywall.
  assert.equal(resolveAppAccess(settledSignedIn, "premium"), "paywall");
  assert.equal(resolveAppAccess({ ...settledSignedIn, isAnonymous: true }, "premium"), "paywall");
});

// ── The alarm never consults access ─────────────────────────────────────────

test("a ringing alarm, or its recital, is shown over every access answer in either mode", () => {
  const routes = ["(tabs)", "onboarding", "paywall", "alarm-ringing", "alarm", undefined];
  for (const mode of MODES) {
    const destinations = new Set([...allInputs()].map((input) => resolveAppAccess(input, mode)));
    for (const destination of destinations) {
      for (const devSkipGates of [false, true]) {
        for (const alarmFlow of ["ringing", "afterStop"]) {
          const decision = resolveRootLayer({ alarmFlow, access: accessStateFor(destination, devSkipGates) });
          assert.equal(decision.layer, "alarm");
          for (const currentRoute of routes) {
            assert.deepEqual(planRootGate({ decision, currentRoute }), { showAlarm: true, redirect: null, overlay: "none" });
          }
        }
      }
    }
  }
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ACCESS_MODULES = ["lib/access", "lib/accessGate", "lib/freeAccess", "lib/remotePaywall", "lib/revenuecat", "app/paywall"];

function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null; // a package
  const stem = base.replace(/\.(tsx?|m?js)$/, "");
  for (const candidate of [base, `${stem}.ts`, `${stem}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every project file a module reaches through its runtime imports (static and dynamic; `import type` is erased). */
function reachable(entry) {
  const seen = new Set();
  const queue = [path.join(ROOT, entry)];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = fs.readFileSync(file, "utf8");
    const statements = [...source.matchAll(/\b(import|export)\s+(type\s+)?(?:[^;"']*?\bfrom\s*)?["']([^"']+)["']/g)]
      .filter((m) => !m[2])
      .map((m) => m[3]);
    const dynamic = [...source.matchAll(/\b(?:import|require)\s*\(\s*["']([^"']+)["']/g)].map((m) => m[1]);
    const specs = [...statements, ...dynamic];
    for (const spec of specs) {
      const next = resolveImport(file, spec);
      if (next) queue.push(next);
    }
  }
  return [...seen].map((file) => path.relative(ROOT, file).replace(/\\/g, "/").replace(/\.(tsx?|m?js)$/, ""));
}

// The modules that stop a ringing alarm or decide the alarm layer. None of them, nor anything
// they import, may reach access or billing: stopping can't wait on, or be refused by, access.
const STOP_PATH = [
  "lib/alarmStopPath.ts",
  "lib/alarmDismissal.ts",
  "lib/androidAlarmNative.ts",
  "lib/rootGate.ts",
  "lib/contracts/navigation.ts",
  "features/shell/alarmSession.ts",
  "features/alarm/index.ts",
];

test("the alarm stop path imports nothing from access or billing", () => {
  for (const entry of STOP_PATH) {
    assert.ok(fs.existsSync(path.join(ROOT, entry)), `${entry} exists`);
    const hits = reachable(entry).filter((file) => ACCESS_MODULES.includes(file));
    assert.deepEqual(hits, [], `${entry} reaches ${hits.join(", ")}`);
  }
});

test("the ringing screens never call the access switch or billing themselves", () => {
  // The legacy app/alarm-ringing.tsx was retired for app/alarm/ringing.tsx (BW-G3-02).
  assert.equal(fs.existsSync(path.join(ROOT, "app/alarm-ringing.tsx")), false);
  for (const screen of ["app/alarm/ringing.tsx"]) {
    const source = fs.readFileSync(path.join(ROOT, screen), "utf8");
    assert.doesNotMatch(
      source,
      /@\/lib\/(access|accessGate|freeAccess|remotePaywall|revenuecat)["']|useSubscription|isBillingActive|hasFullAccess|resolveAppAccess|\/paywall/,
      screen,
    );
  }
});

test("the root gate reads access only through the switch", () => {
  const root = fs.readFileSync(path.join(ROOT, "app/_layout.tsx"), "utf8");
  assert.match(root, /resolveAppAccess\(/);
  assert.doesNotMatch(root, /resolveAccessDestination/);
  // The alarm flow is decided before access (navigation contract §3.4).
  assert.match(root, /resolveRootLayer\(\{ alarmFlow: alarmSession\.flow, access \}\)/);
});

test("billing stays dormant while everything is free: RevenueCat, trial calls, review grant, upsell", () => {
  const rc = fs.readFileSync(path.join(ROOT, "lib/revenuecat.tsx"), "utf8");
  assert.match(rc, /const billingEnabled = isBillingActive\(\) &&/);
  const auth = fs.readFileSync(path.join(ROOT, "context/AuthContext.tsx"), "utf8");
  assert.match(auth, /const refreshFreeTrial = useCallback\(async \(\) => \{\s*\/\/[^\n]*\n\s*if \(!isBillingActive\(\)\)/);
  assert.match(auth, /const startFreeTrial = useCallback\(async \(\): Promise<string> => \{(\s*\/\/[^\n]*\n)*\s*if \(!isBillingActive\(\)\) return "";/);
  assert.match(auth, /if \(!isBillingActive\(\) \|\| !userId \|\| user\?\.is_anonymous === true\)/);
  const settings = fs.readFileSync(path.join(ROOT, "app/(tabs)/me/settings/index.tsx"), "utf8");
  assert.match(settings, /\{isBillingActive\(\) && !isSubscribed && !subscriptionLoading &&/);
});
