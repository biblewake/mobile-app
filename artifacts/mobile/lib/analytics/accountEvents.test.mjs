// sign_up_completed and permission_result (BW-G2-09): the pure mappings, plus source checks that
// onboarding sends them through the dictionary-checked wrapper.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  alarmKitPermissionResult,
  isNewlyCreatedAccount,
  notificationPermissionResult,
} from "./accountEvents.ts";
import { EVENTS } from "../contracts/events.ts";
import { validateClientEvent } from "./clientEvents.ts";

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), "utf8");

test("notification responses map to the dictionary's results", () => {
  assert.equal(notificationPermissionResult({ status: "granted", granted: true }), "granted");
  assert.equal(notificationPermissionResult({ status: "denied", granted: false }), "denied");
  assert.equal(notificationPermissionResult({ status: "undetermined", granted: false }), "not_asked");
  // iOS provisional (3) and ephemeral (4) are partial grants.
  assert.equal(notificationPermissionResult({ status: "granted", granted: true, ios: { status: 3 } }), "limited");
  assert.equal(notificationPermissionResult({ status: "granted", granted: true, ios: { status: 4 } }), "limited");
  assert.equal(notificationPermissionResult({ status: "granted", granted: true, ios: { status: 2 } }), "granted");
  assert.equal(notificationPermissionResult({ status: "denied", granted: false, ios: { status: 1 } }), "denied");
  for (const junk of [null, undefined, "granted", 1, {}, { status: "weird" }]) {
    assert.equal(notificationPermissionResult(junk), "not_asked", String(junk));
  }
});

test("AlarmKit statuses map to the dictionary's results; unavailable was never asked", () => {
  assert.equal(alarmKitPermissionResult("authorized"), "granted");
  assert.equal(alarmKitPermissionResult("denied"), "denied");
  assert.equal(alarmKitPermissionResult("notDetermined"), "not_asked");
  assert.equal(alarmKitPermissionResult("unavailable"), "not_asked");
  assert.equal(alarmKitPermissionResult(undefined), "not_asked");
});

test("every mapped result is a valid permission_result in the dictionary", () => {
  const results = new Set([
    ...["granted", "denied", "undetermined"].map((status) => notificationPermissionResult({ status })),
    notificationPermissionResult({ status: "granted", ios: { status: 3 } }),
    ...["authorized", "denied", "notDetermined", "unavailable"].map(alarmKitPermissionResult),
  ]);
  const allowed = EVENTS.permission_result.properties.result;
  for (const result of results) assert.ok(allowed.includes(result), result);
  // The wrapper accepts exactly what onboarding sends.
  for (const permission of ["notifications", "alarmkit"]) {
    for (const result of results) {
      assert.equal(validateClientEvent("permission_result", { permission, result, context: "onboarding" }).ok, true, `${permission} ${result}`);
    }
  }
  for (const method of ["anonymous", "apple", "google"]) {
    assert.equal(validateClientEvent("sign_up_completed", { method }).ok, true, method);
  }
});

test("a sign-in counts as a sign-up only when it created the account", () => {
  const at = "2026-12-10T08:00:00.000Z";
  assert.equal(isNewlyCreatedAccount({ created_at: at, last_sign_in_at: "2026-12-10T08:00:01.200Z" }), true);
  assert.equal(isNewlyCreatedAccount({ created_at: "2026-11-01T08:00:00Z", last_sign_in_at: at }), false);
  assert.equal(isNewlyCreatedAccount({ created_at: at, last_sign_in_at: "2026-12-10T08:01:00.001Z" }), false);
  for (const unknown of [null, undefined, {}, { created_at: at }, { created_at: "x", last_sign_in_at: at }]) {
    assert.equal(isNewlyCreatedAccount(unknown), false, JSON.stringify(unknown));
  }
});

test("onboarding sends both events through the wrapper, once per real request or account", () => {
  const permissions = read("../../features/onboarding/permissions.ts");
  assert.match(permissions, /track\("permission_result", \{ permission, result, context: "onboarding" \}\)/);
  assert.match(permissions, /Platform\.OS === "android" \? "notifications" : "alarmkit"/);
  // Still never throws: every request sits in try/catch and resolves to a result.
  assert.equal((permissions.match(/catch \{/g) ?? []).length, 2);

  const finish = read("../../features/onboarding/finish.ts");
  assert.match(finish, /if \(status === "signingIn" && hasIdentity\) \{[\s\S]*?trackAnonymousSignUp\(\);[\s\S]*?setStatus\("running"\)/);
  assert.equal((finish.match(/trackAnonymousSignUp\(\)/g) ?? []).length, 1);

  // A failed or cancelled sign-in returns before the sign-up is counted.
  const account = read("../../features/onboarding/account/AccountStep.tsx");
  assert.match(account, /\(\) => signInProvider\(chosen\)\);\s*if \(result === "queued"\) return "queued";\s*if \(result === "failed"\) return "generic";\s*trackProviderSignUp\(chosen\.provider\);/);
  const analytics = read("../../features/onboarding/analytics.ts");
  assert.match(analytics, /if \(isNewlyCreatedAccount\(data\.session\?\.user\)\) track\("sign_up_completed", \{ method \}\)/);
  assert.match(analytics, /track\("sign_up_completed", \{ method: "anonymous" \}\)/);
});
