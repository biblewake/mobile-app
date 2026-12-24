// Deleting an alarm: gone only when the phone has let go of it, and gone for good.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { deletedAlarms, finishDeletes, setDeleted, withUsableId } from "./savedAlarms.ts";

const memory = () => {
  const data = new Map();
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
};
const ok = async () => {};

test("deletes are remembered per account until the account has dropped them", async () => {
  const s = memory();
  await setDeleted(s, "u1", "a", true);
  await setDeleted(s, "u1", "b", true);
  assert.deepEqual(await deletedAlarms(s, "u1"), ["a", "b"]);
  assert.deepEqual(await deletedAlarms(s, "u2"), []);
  await setDeleted(s, "u1", "a", false);
  await setDeleted(s, "u1", "b", false);
  assert.equal(s.data.size, 0);
});

test("a delete made offline stays hidden, and is forgotten once the account catches up", async () => {
  const s = memory();
  await setDeleted(s, "u", "a", true);
  const offline = await finishDeletes(s, "u", { cancel: ok, drop: async () => false });
  assert.deepEqual([...offline.gone], ["a"]);
  assert.deepEqual(await deletedAlarms(s, "u"), ["a"]);
  await finishDeletes(s, "u", { cancel: ok, drop: async () => true });
  assert.deepEqual(await deletedAlarms(s, "u"), []);
});

test("an alarm the phone still holds is shown again, and the account's copy is kept", async () => {
  const s = memory();
  await setDeleted(s, "u", "a", true);
  let dropped = false;
  const { gone, held } = await finishDeletes(s, "u", { cancel: async () => { throw new Error("held"); }, drop: async () => (dropped = true) });
  assert.equal(gone.size, 0);
  assert.deepEqual([...held], ["a"]);
  assert.equal(dropped, false);
  assert.deepEqual(await deletedAlarms(s, "u"), []);
});

test("broken storage never throws", async () => {
  const broken = { getItem: async () => "{", setItem: async () => { throw new Error(); }, removeItem: async () => {} };
  assert.deepEqual(await deletedAlarms(broken, "u"), []);
  await setDeleted(broken, "u", "a", true);
});

test("an iPhone alarm under an id AlarmKit refuses gets a UUID; Android keeps the id it is armed under", () => {
  const uuid = "00000000-0000-4000-8000-000000000001";
  assert.equal(withUsableId("ios", { id: "1796802362095f0" }, () => uuid).id, uuid);
  assert.equal(withUsableId("android", { id: "1796802362095f0" }, () => uuid).id, "1796802362095f0");
  assert.equal(withUsableId("ios", { id: uuid }, () => "x").id, uuid);
});

test("AlarmContext: ids are UUIDs, and a delete reports success only after the phone cancelled", () => {
  const ctx = readFileSync(new URL("../../context/AlarmContext.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(ctx, /function generateId\(\): string \{\n\s+return Crypto\.randomUUID\(\)\.toLowerCase\(\);/);
  assert.doesNotMatch(ctx, /Math\.random/);
  const del = ctx.slice(ctx.indexOf("const deleteAlarm"), ctx.indexOf("const toggleAlarm"));
  const cancel = del.indexOf("await cancelForPlatform(id);");
  assert.ok(cancel > 0 && cancel < del.indexOf("prev.filter"), "cancelled on the phone before it leaves the list");
  assert.match(del, /markUndeleted\(id, true\);\n\s+return \{ success: false \};/);
});
