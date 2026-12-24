// Signing in: every alarm armed on the phone ends up in the account's list, once, and no real
// account's alarms ever reach another account.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { uuidv5 } from "../../features/alarm/occurrenceId.ts";
import { ALARM_OCCURRENCE_NAMESPACE } from "../contracts/ids.ts";
import { MOVE_KEYS as KEY, announceMoved, forgetAnonymous, moveAlarms, noteUser, onAlarmsMoved } from "./moveAlarms.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

/** A phone and an account table. `armed` is what would ring. */
function phone({ armed = [] } = {}) {
  const data = new Map();
  const storage = { getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
  const rows = new Map(); // id -> user
  const rings = new Set(armed);
  const log = [];
  const steps = (userId, over = {}) => ({
    newId: (old) => uuidv5(ALARM_OCCURRENCE_NAMESPACE, `move|${old.toLowerCase()}|${userId}`),
    insert: async (moves) => moves.forEach((m) => rows.has(m.id) || rows.set(m.id, userId)),
    arm: async (a) => { log.push(`arm ${a.id}`); if (a.enabled !== false) rings.add(a.id); },
    cancel: async (id) => { log.push(`cancel ${id}`); rings.delete(id); },
    ...over,
  });
  const put = (key, value) => data.set(key, typeof value === "string" ? value : JSON.stringify(value));
  const listed = (userId) => [...rows].filter(([, u]) => u === userId).map(([id]) => id);
  return { data, storage, rows, rings, log, steps, put, listed };
}
const everythingListed = (p, userId) => assert.deepEqual([...p.rings].sort(), p.listed(userId).sort(), "armed and listed are the same");

test("an alarm on the phone only keeps its id: nothing is re-armed and it rings once", async () => {
  const p = phone({ armed: [A] });
  p.put(KEY.local, [{ id: A }]);
  assert.equal(await moveAlarms(p.storage, "u", p.steps("u")), true);
  assert.deepEqual(p.listed("u"), [A]);
  assert.deepEqual(p.log, []);
  everythingListed(p, "u");
  assert.equal(await moveAlarms(p.storage, "u", p.steps("u")), false, "moved, not copied: there is nothing left");
});

test("alarms made after signing out move at the next sign-in too", async () => {
  const p = phone();
  p.put(KEY.local, [{ id: A }]);
  await moveAlarms(p.storage, "u", p.steps("u"));
  p.rings.add(A).add(B);
  p.put(KEY.local, [{ id: B }]);
  await moveAlarms(p.storage, "u", p.steps("u"));
  assert.deepEqual(p.listed("u").sort(), [A, B]);
});

test("an old kind of id gets a new one, armed before the old one is cancelled", async () => {
  const p = phone({ armed: ["1796802362095f0"] });
  p.put(KEY.local, [{ id: "1796802362095f0" }]);
  await moveAlarms(p.storage, "u", p.steps("u"));
  assert.match(p.log[0], /^arm /);
  assert.equal(p.log[1], "cancel 1796802362095f0");
  everythingListed(p, "u");
});

test("what an older version already copied isn't added again", async () => {
  const p = phone();
  p.put(KEY.copiedBefore, "1");
  p.put(KEY.local, [{ id: "1796802362095f0" }, { id: A }]);
  await moveAlarms(p.storage, "u", p.steps("u"));
  assert.deepEqual(p.listed("u"), [A]);
  assert.deepEqual(JSON.parse(p.data.get(KEY.local)), [{ id: "1796802362095f0" }]);
});

test("alarms of an anonymous session follow the user into their account", async () => {
  const p = phone({ armed: [A] });
  p.rows.set(A, "anon");
  await noteUser(p.storage, { id: "anon", anonymous: true });
  p.put(KEY.cache, { owner: "anon", alarms: [{ id: A, enabled: true }, { id: B, enabled: false }] });
  await noteUser(p.storage, { id: "u", anonymous: false });
  p.put(KEY.cache, { owner: "u", alarms: [] }); // the new user's list has loaded meanwhile
  await moveAlarms(p.storage, "u", p.steps("u"));
  assert.equal(p.listed("u").length, 2, "switched off ones too");
  assert.equal(p.rings.size, 1);
  assert.ok(p.listed("u").includes([...p.rings][0]));
  assert.equal(p.rings.has(A), false);
});

test("adding an email to an anonymous session changes nothing", async () => {
  const p = phone({ armed: [A] });
  await noteUser(p.storage, { id: "same", anonymous: true });
  p.put(KEY.cache, { owner: "same", alarms: [{ id: A }] });
  await noteUser(p.storage, { id: "same", anonymous: false });
  assert.equal(await moveAlarms(p.storage, "same", p.steps("same")), false);
  assert.deepEqual([...p.rings], [A]);
});

test("alarms never move from one real account to another, nor after an anonymous user signs out", async () => {
  const p = phone();
  await noteUser(p.storage, { id: "first", anonymous: false });
  p.put(KEY.cache, { owner: "first", alarms: [{ id: A }] });
  await noteUser(p.storage, { id: "second", anonymous: false });
  assert.equal(await moveAlarms(p.storage, "second", p.steps("second")), false);

  const q = phone();
  await noteUser(q.storage, { id: "anon", anonymous: true });
  q.put(KEY.cache, { owner: "anon", alarms: [{ id: A }] });
  await forgetAnonymous(q.storage);
  await noteUser(q.storage, { id: "someone", anonymous: false });
  assert.equal(await moveAlarms(q.storage, "someone", q.steps("someone")), false);
});

test("a failed move leaves everything for the next try, and a repeated one adds nothing", async () => {
  const p = phone({ armed: [A, B] });
  p.put(KEY.local, [{ id: A }]);
  p.put(KEY.carried, { to: "u", alarms: [{ id: B }] });
  await assert.rejects(moveAlarms(p.storage, "u", p.steps("u", { insert: async () => { throw new Error("offline"); } })));
  assert.deepEqual([...p.rings], [A, B], "nothing was cancelled");
  // The rows arrived, but the app closed before it could tidy up.
  const { [KEY.local]: local, [KEY.carried]: carried } = Object.fromEntries(p.data);
  await moveAlarms(p.storage, "u", p.steps("u"));
  p.put(KEY.local, local);
  p.put(KEY.carried, carried);
  await moveAlarms(p.storage, "u", p.steps("u"));
  assert.equal(p.listed("u").length, 2);
  everythingListed(p, "u");
});

test("if the new id can't be armed, the old alarm still wakes them", async () => {
  const p = phone({ armed: [A] });
  p.put(KEY.carried, { to: "u", alarms: [{ id: A }] });
  await moveAlarms(p.storage, "u", p.steps("u", { arm: async () => { throw new Error("denied"); } }));
  assert.deepEqual([...p.rings], [A]);
});

test("the list is read again after a move, and the last user is noted before anything replaces it", () => {
  let reads = 0;
  const off = onAlarmsMoved(() => reads++);
  announceMoved();
  off();
  announceMoved();
  assert.equal(reads, 1);
  const read = (f) => readFileSync(new URL(`../../context/${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(read("AlarmContext.tsx"), /useEffect\(\(\) => onAlarmsMoved\(retryLoadAlarms\)/);
  const auth = read("AuthContext.tsx");
  const order = ["await noteUser(AsyncStorage", "await ensureUserRow(user);", "await moveAlarmsToAccount(userId);"].map((x) => auth.lastIndexOf(x));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
  assert.match(auth, /upsert\(rows, \{ onConflict: "id", ignoreDuplicates: true \}\)/);
});
