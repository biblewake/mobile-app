import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../../features/onboarding/SaveProgress.tsx", import.meta.url), "utf8");

test("provider sign-in checks pending progress and completes through the returning account path", () => {
  const flow = source.slice(source.indexOf("const signIn ="), source.indexOf("const chooseProvider ="));
  assert.match(flow, /pendingSettlements\(\)[\s\S]*?signInWithApple\(\)[\s\S]*?signInWithNativeGoogle\(\)/);
  assert.match(flow, /if \(!success\)[\s\S]*?return;[\s\S]*?proceed\(true\)/);
  assert.match(source, /user\?\.is_anonymous[\s\S]*?go\("switch"\);[\s\S]*?setSwitchProvider\(provider\)/);
  assert.match(source, /Platform.OS === "ios"[\s\S]*?onboarding-apple-sign-in/);
});
