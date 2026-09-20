import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { completeAlarmDismissal } from "./alarmDismissal.ts";
import {
  claimAccountContinuation,
  createGoogleOAuthOptions,
} from "./authFlow.ts";
import { readFeatureFlag } from "./featureFlags.ts";
import { createHapticsAdapter } from "./hapticsAdapter.ts";

const bootReceiverPluginSource = readFileSync(
  new URL("../plugins/withBootReceiver.js", import.meta.url),
  "utf8",
);

test("Android alarm module generates the React Native 0.81 activity accessor", () => {
  assert.match(
    bootReceiverPluginSource,
    /val activity = reactApplicationContext\.currentActivity/,
  );
  assert.doesNotMatch(
    bootReceiverPluginSource,
    /val activity = currentActivity/,
  );
});

test("Android haptics delegate to the native Expo implementation", async () => {
  const calls = [];
  const native = {
    ImpactFeedbackStyle: { Light: "light" },
    NotificationFeedbackType: { Success: "success" },
    impactAsync: async (style) => { calls.push(["impact", style]); },
    notificationAsync: async (type) => { calls.push(["notification", type]); },
    selectionAsync: async () => { calls.push(["selection"]); },
  };
  const haptics = createHapticsAdapter("android", native);

  await haptics.impactAsync("light");
  await haptics.notificationAsync("success");
  await haptics.selectionAsync();

  assert.deepEqual(calls, [
    ["impact", "light"],
    ["notification", "success"],
    ["selection"],
  ]);
});

test("web haptics remain a safe no-op", async () => {
  let called = false;
  const native = {
    ImpactFeedbackStyle: {},
    NotificationFeedbackType: {},
    impactAsync: async () => { called = true; },
    notificationAsync: async () => { called = true; },
    selectionAsync: async () => { called = true; },
  };
  const haptics = createHapticsAdapter("web", native);

  await haptics.selectionAsync();
  assert.equal(called, false);
});

test("final alarm dismissal stops the alarm and goes home even when unlock fails", async () => {
  const calls = [];

  await completeAlarmDismissal({
    requestUnlock: async () => {
      calls.push("unlock");
      return false;
    },
    stopAlarm: async () => { calls.push("stop"); },
    navigateHome: () => { calls.push("home"); },
  });

  assert.deepEqual(calls, ["unlock", "stop", "home"]);
});

test("Google OAuth explicitly requests account selection", () => {
  assert.deepEqual(createGoogleOAuthOptions("biblewake://oauth-callback"), {
    redirectTo: "biblewake://oauth-callback",
    skipBrowserRedirect: true,
    queryParams: { prompt: "select_account" },
  });
});

test("a configured anonymous session advances the account screen exactly once", () => {
  const continuedRef = { current: false };
  const anonymousSession = { user: { is_anonymous: true } };

  assert.equal(
    claimAccountContinuation(continuedRef, anonymousSession, "anonymous"),
    true,
  );
  assert.equal(
    claimAccountContinuation(continuedRef, anonymousSession, "anonymous"),
    false,
  );
});

test("an unrelated anonymous session does not advance the account screen", () => {
  assert.equal(
    claimAccountContinuation(
      { current: false },
      { user: { is_anonymous: true } },
      null,
    ),
    false,
  );
});

test("feature flags apply a true-to-false refresh", async () => {
  const values = [true, false];
  const query = async () => ({
    data: { value: values.shift() },
    error: null,
  });

  assert.equal(await readFeatureFlag(query, "show_guest_login"), true);
  assert.equal(await readFeatureFlag(query, "show_guest_login"), false);
});

test("feature flag errors fail closed", async () => {
  const query = async () => ({
    data: null,
    error: { code: "PGRST116", message: "not found" },
  });

  assert.equal(await readFeatureFlag(query, "missing"), false);
});