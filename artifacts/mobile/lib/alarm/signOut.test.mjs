// Signing out cancels the account's alarms on this phone; signing back in sets them again.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { cancelForSignOut, restoreAfterSignOut } from "./signOut.ts";

const memory = () => {
  const data = new Map();
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
};
const OUT = new Date(2026, 11, 24, 20, 0).getTime();
const at = (d, h) => new Date(2026, 11, d, h).getTime();
const daily = { id: "daily", hour: 6, minute: 30, isPM: false, days: Array(7).fill(true), scheduleType: "scheduled", name: "", verseRef: "", enabled: true };
const once = { ...daily, id: "once", days: Array(7).fill(false), scheduleType: "one-time" };
const signedOut = async () => {
  const s = memory();
  assert.equal(await cancelForSignOut(s, "u", async () => {}, { now: OUT }), true);
  return s;
};
const restore = async (s, alarms, now, userId = "u", arm) => {
  const armed = [];
  const passed = await restoreAfterSignOut(s, userId, alarms, arm ?? (async (a) => void armed.push(a.id)), now);
  return { armed, passed: [...passed] };
};

test("signing back in sets every alarm that was on, once", async () => {
  const s = await signedOut();
  assert.deepEqual(await restore(s, [daily, once, { ...daily, id: "off", enabled: false }], at(24, 21)), { armed: ["daily", "once"], passed: [] });
  assert.deepEqual(await restore(s, [daily], at(24, 22)), { armed: [], passed: [] }, "an ordinary load sets nothing");
});

test("a one-time alarm whose moment passed meanwhile is switched off, not moved to another day", async () => {
  assert.deepEqual(await restore(await signedOut(), [daily, once], at(26, 12)), { armed: ["daily"], passed: ["once"] });
  const later = { ...once, changedAt: at(26, 10) };
  assert.deepEqual(await restore(await signedOut(), [later], at(26, 12)), { armed: ["once"], passed: [] }, "set on another phone since");
});

test("another account, or one that never signed out here, is left alone", async () => {
  assert.deepEqual(await restore(await signedOut(), [daily], at(24, 21), "someone-else"), { armed: [], passed: [] });
});

test("one alarm that can't be set doesn't stop the others", async () => {
  const armed = [];
  await restore(await signedOut(), [{ ...daily, id: "bad" }, daily], at(24, 21), "u", async (a) => {
    if (a.id === "bad") throw new Error("denied");
    armed.push(a.id);
  });
  assert.deepEqual(armed, ["daily"]);
});

test("a phone that fails or hangs is reported, and never holds signing out up", async () => {
  assert.equal(await cancelForSignOut(memory(), "u", async () => { throw new Error("held"); }), false);
  assert.equal(await cancelForSignOut(memory(), "u", () => new Promise(() => {}), { waitMs: 20 }), false);
  const broken = { ...memory(), setItem: async () => { throw new Error("full"); } };
  assert.equal(await cancelForSignOut(broken, "u", async () => {}), true);
});

test("only a deliberate sign-out cancels, and the message says so", () => {
  const auth = readFileSync(new URL("../../context/AuthContext.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(auth.match(/cancelAll\(/g).length, 1);
  const signOut = auth.slice(auth.indexOf("const signOut = useCallback"), auth.indexOf("const isAnonymous ="));
  assert.ok(signOut.indexOf('cancelAll("signed-out")') < signOut.indexOf("await clearIdentity()"));
  assert.doesNotMatch(auth.slice(auth.indexOf("onAuthStateChange("), auth.indexOf("const signOut = useCallback")), /cancelForSignOut|cancelAll/);
  const en = JSON.parse(readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8")).settingsV2;
  for (const text of [en.outBody, en.guestWarn]) assert.match(text, /turned off/);
});
