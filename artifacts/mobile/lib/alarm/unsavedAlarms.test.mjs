// An alarm the account couldn't take still rings, so it stays in the list until the account has it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { readUnsaved, saveUnsaved, withUnsaved, writeUnsaved } from "./unsavedAlarms.ts";

const memory = () => {
  const data = new Map();
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
};
const none = new Set();
const ids = (list) => list.map((a) => a.id);

test("still offline: it stays in the list, load after load", async () => {
  const s = memory();
  await writeUnsaved(s, "u", [{ id: "a", hour: 6 }]);
  for (let i = 0; i < 2; i++) {
    const got = await saveUnsaved(s, "u", [{ id: "b" }], { deleted: none, save: async () => { throw new Error("offline"); } });
    assert.deepEqual(ids(got.alarms), ["b", "a"]);
    assert.deepEqual([...got.waiting], ["a"]);
  }
  assert.deepEqual(ids(withUnsaved([{ id: "b" }], await readUnsaved(s, "u"))), ["b", "a"], "and when the account can't be read at all");
});

test("once the account takes it, it is listed once and forgotten here", async () => {
  const s = memory();
  await writeUnsaved(s, "u", [{ id: "a" }]);
  const got = await saveUnsaved(s, "u", [], { deleted: none, save: async () => true });
  assert.deepEqual(ids(got.alarms), ["a"]);
  assert.equal(got.waiting.size, 0);
  assert.equal(s.data.size, 0);
  assert.deepEqual(ids((await saveUnsaved(s, "u", [{ id: "a" }], { deleted: none, save: async () => true })).alarms), ["a"]);
});

test("a save whose answer got lost gives one alarm, with the phone's later edit", async () => {
  const s = memory();
  await writeUnsaved(s, "u", [{ id: "a", hour: 7 }]);
  const got = await saveUnsaved(s, "u", [{ id: "a", hour: 6 }], { deleted: none, save: async () => true });
  assert.deepEqual(got.alarms, [{ id: "a", hour: 7 }]);
});

test("a deleted one is neither saved nor listed, and another account never sees it", async () => {
  const s = memory();
  await writeUnsaved(s, "u", [{ id: "a" }]);
  assert.deepEqual((await saveUnsaved(s, "other", [], { deleted: none, save: async () => assert.fail() })).alarms, []);
  assert.deepEqual((await saveUnsaved(s, "u", [], { deleted: new Set(["a"]), save: async () => assert.fail() })).alarms, []);
  assert.equal(s.data.size, 0);
});

test("a broken store never hides the account's alarms", async () => {
  const broken = { getItem: async () => "{", setItem: async () => { throw new Error(); }, removeItem: async () => { throw new Error(); } };
  assert.deepEqual(ids((await saveUnsaved(broken, "u", [{ id: "b" }], { deleted: none, save: async () => true })).alarms), ["b"]);
});

test("AlarmContext: one id for both sides, kept before the save is called done, shown when a load fails", () => {
  const ctx = readFileSync(new URL("../../context/AlarmContext.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const add = ctx.slice(ctx.indexOf("const addAlarm = useCallback"), ctx.indexOf("const updateAlarm = useCallback"));
  assert.match(add, /\.insert\(\{ \.\.\.row, id \}\)/);
  assert.match(add, /newAlarm = \{ \.\.\.alarm, id \};/);
  assert.ok(add.lastIndexOf("await writeUnsaved(") < add.lastIndexOf("setAlarms((prev)"));
  assert.equal(ctx.match(/setAlarmsFetchError\(true\)/g).length, 2, "one for the account (with the unsaved ones), one for the phone's own list");
  assert.match(ctx, /const saved = joined\.alarms\.map\([^\n]+\n[^\n]+\n\s+const passed = await restoreAfterSignOut\(AsyncStorage, userId, saved, rearm\);/, "signing back in sets unsaved alarms again too");
  assert.match(ctx, /if \(userId && !unsaved\.current\.has\(id\)\) \{\n\s+\/\/ Convert camelCase/, "an edit doesn't fail on a row the account doesn't have");
});
