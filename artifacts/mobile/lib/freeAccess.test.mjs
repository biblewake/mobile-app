import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  freeAccessCacheKey,
  isCurrentFreeAccessRequest,
  readFreeAccess,
  validatedFreeAccessEnd,
  withFreeAccessTimeout,
} from "./freeAccess.ts";
import { isFreeTrialActive, resolveAppAccess } from "./access.ts";
import { resolveRootLayer } from "./contracts/navigation.ts";
import { accessStateFor, planRootGate } from "./rootGate.ts";

const end = "2026-10-20T12:00:00Z";

test("server dates are cached without changing the issued end time", async () => {
  let cached;
  const result = await readFreeAccess({
    readRemote: async () => end,
    readCached: async () => null,
    writeCached: async (value) => { cached = value; },
  });
  assert.deepEqual(result, { endsAt: end, error: false });
  assert.equal(cached, end);
});

test("an unavailable server can use the same account's last verified date, and reports the error", async () => {
  const result = await readFreeAccess({
    readRemote: async () => { throw new Error("Offline"); },
    readCached: async () => end,
    writeCached: async () => assert.fail("must not write on remote failure"),
  });
  assert.deepEqual(result, { endsAt: end, error: true });
});

test("offline fallback never creates or extends a trial", async () => {
  const result = await readFreeAccess({
    readRemote: async () => { throw new Error("Offline"); },
    readCached: async () => end,
    writeCached: async () => {},
  });
  assert.equal(isFreeTrialActive(result.endsAt, Date.parse(end)), false);
  assert.equal(resolveAppAccess({
    onboardingComplete: true, authLoading: false,
    freeTrialLoading: false, freeTrialActive: false,
    hasUser: true, isGuest: false, isAnonymous: false,
    reviewAccessDecisionLoading: false, hasAndroidReviewAccess: false,
    subscriptionLoading: false, isSubscribed: false,
    enforceAccountScopedAccess: true,
  }, "premium"), "paywall");
});

test("an access error with no valid cache remains unknown instead of granting free time", async () => {
  for (const cached of [null, "bad timestamp"]) {
    const result = await readFreeAccess({
      readRemote: async () => { throw new Error("Offline"); },
      readCached: async () => cached,
      writeCached: async () => {},
    });
    assert.deepEqual(result, { endsAt: null, error: true });
  }
});

test("a server's missing record is authoritative, even when an old local cache exists", async () => {
  const result = await readFreeAccess({
    readRemote: async () => null,
    readCached: async () => end,
    writeCached: async () => {},
  });
  assert.deepEqual(result, { endsAt: null, error: false });
});

test("cache persistence failure does not block verified access", async () => {
  assert.deepEqual(await readFreeAccess({
    readRemote: async () => end,
    readCached: async () => null,
    writeCached: async () => { throw new Error("Storage full"); },
  }), { endsAt: end, error: false });
});

test("invalid dates never unlock access", () => {
  for (const value of [null, undefined, "", {}, "not a date"]) {
    assert.equal(validatedFreeAccessEnd(value), null);
  }
});

test("account-specific cache keys and request guards cannot reuse another login's response", () => {
  assert.notEqual(freeAccessCacheKey("account-a"), freeAccessCacheKey("account-b"));
  const request = {
    requestId: 1, latestRequestId: 1,
    userId: "account-a", currentUserId: "account-a",
  };
  assert.equal(isCurrentFreeAccessRequest(request), true);
  assert.equal(isCurrentFreeAccessRequest({ ...request, currentUserId: "account-b" }), false);
  assert.equal(isCurrentFreeAccessRequest({ ...request, currentUserId: null }), false);
  assert.equal(isCurrentFreeAccessRequest({ ...request, latestRequestId: 2 }), false);
});

test("hung access requests settle with a retryable error", async () => {
  await assert.rejects(
    withFreeAccessTimeout(new Promise(() => {}), 5),
    /timed out/,
  );
  assert.equal(await withFreeAccessTimeout(Promise.resolve("ready")), "ready");
});

test("onboarding has no rendered paywall or RevenueCat hook, and saves free access before opening Home", () => {
  // The v2 onboarding (BW-G2-07): the finish lives in features/onboarding/finish.ts.
  for (const folder of ["../app/onboarding/", "../features/onboarding/"]) {
    const dir = new URL(folder, import.meta.url);
    for (const file of fs.readdirSync(dir, { recursive: true }).filter((name) => /\.tsx?$/.test(name))) {
      assert.doesNotMatch(fs.readFileSync(new URL(file.replaceAll("\\", "/"), dir), "utf8"), /useSubscription|<Paywall/, file);
    }
  }
  const finish = fs.readFileSync(new URL("../features/onboarding/finish.ts", import.meta.url), "utf8");
  assert.doesNotMatch(finish, /useSubscription|<Paywall/);
  assert.match(finish, /await startFreeTrial\(\);[\s\S]*?await completeOnboarding\(\)/);
  assert.match(finish, /setStatus\("failed"\)/);
  // Finishing, and trying again, can't make an alarm. The preparing screen does, once: the id is
  // saved before the alarm is added under it (behaviour: lib/onboarding/prepare.test.mjs).
  assert.doesNotMatch(finish, /addAlarm|useAlarms/);
  const prepare = fs.readFileSync(new URL("../features/onboarding/usePrepare.ts", import.meta.url), "utf8");
  assert.match(prepare, /await savePatch\(\{ registrationId: plan\.id \}\)[\s\S]*?addAlarm\([\s\S]*?\{ id: plan\.id, owner \}\)/);
  const last = fs.readFileSync(new URL("../features/onboarding/Onboarding.tsx", import.meta.url), "utf8");
  assert.match(last, /failed/);
});

test("hard-paywall redirects cover deep links and prevent dismissal without bypassing entitlements", () => {
  const root = fs.readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
  const paywall = fs.readFileSync(new URL("../app/paywall.tsx", import.meta.url), "utf8");
  // The redirect decision moved to lib/rootGate.ts on resolveRootLayer (BW-G2-03).
  assert.match(root, /planRootGate\(/);
  assert.match(root, /router\.replace\(livePlan\.redirect\)/);
  const paywallGate = resolveRootLayer({ alarmFlow: "none", access: accessStateFor("paywall", false) });
  assert.equal(planRootGate({ decision: paywallGate, currentRoute: "(tabs)" }).redirect, "/paywall");
  assert.equal(planRootGate({ decision: paywallGate, currentRoute: "settings" }).redirect, "/paywall");
  assert.equal(planRootGate({ decision: paywallGate, currentRoute: "paywall" }).redirect, null);
  assert.match(root, /gestureEnabled: false/);
  assert.match(paywall, /hardwareBackPress/);
  assert.match(paywall, /presentRemotePaywall/);
  assert.doesNotMatch(paywall, /router\.(replace|push|back)/);
});

test("database grants existing accounts seven days at rollout and never resets a started trial", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/004_free_access_trials.sql", import.meta.url), "utf8");
  assert.match(sql, /from auth.users/);
  assert.match(sql, /transaction_timestamp\(\) \+ interval '7 days'/);
  assert.equal((sql.match(/on conflict \(user_id\) do nothing/g) ?? []).length, 2);
  assert.match(sql, /revoke all on public.user_free_access_trials from anon, authenticated/);
  assert.match(sql, /auth.uid\(\)/);
  assert.match(sql, /expected_user_id is distinct from requesting_user_id/);
  assert.doesNotMatch(sql, /do update/i);
});
