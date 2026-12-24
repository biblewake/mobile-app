// Onboarding's alarm, from "Set my alarm" to signed in: listed once and armed once, on every path.
// The account move is the app's own (lib/alarm/moveAlarms.ts), with a phone and a server made of maps.
import test from "node:test";
import assert from "node:assert/strict";
import { MOVE_KEYS, moveAlarms, noteUser } from "../alarm/moveAlarms.ts";
import { alarmOwner, planAlarm } from "./prepare.ts";

const ALARM = { hour: 6, minute: 30 };
const uuid = (n) => `0000000${n}-0000-4000-8000-000000000000`;
let made = 0;
const newId = () => uuid((made += 1));

function world() {
  const store = new Map();
  const storage = {
    getItem: async (k) => store.get(k) ?? null,
    setItem: async (k, v) => void store.set(k, v),
    removeItem: async (k) => void store.delete(k),
  };
  const armed = new Map(); // on the phone, by id: the same id replaces
  const rows = new Map(); // on the server, by id
  const w = {
    storage, armed, rows, user: null, permitted: true,
    /** The list the Alarms tab shows. */
    listed: () => (w.user ? [...rows.values()].filter((r) => r.owner === w.user.id) : JSON.parse(store.get(MOVE_KEYS.local) ?? "[]")),
    /** AlarmContext.addAlarm, with a registration id. `crash` stops it part way. */
    async add(id, crash) {
      if (!w.permitted) return false;
      if (w.user) {
        if (rows.has(id)) return false;
        rows.set(id, { ...ALARM, id, owner: w.user.id });
        if (crash === "saved") throw new Error("closed");
      }
      armed.set(id, w.user?.id ?? "local");
      if (crash === "armed") throw new Error("closed");
      if (!w.user) store.set(MOVE_KEYS.local, JSON.stringify([...w.listed(), { ...ALARM, id }]));
      await w.remember();
      return true;
    },
    async remember() {
      store.set(MOVE_KEYS.cache, JSON.stringify({ owner: w.user?.id ?? null, alarms: w.listed() }));
    },
    /** AuthContext's per-user setup, which runs when the user id changes. */
    async signedIn(user) {
      w.user = user;
      await noteUser(storage, user);
      await moveAlarms(storage, user.id, {
        newId: (old) => `m${old.slice(1)}`,
        insert: async (moves) => { for (const m of moves) if (!rows.has(m.id)) rows.set(m.id, { ...m.alarm, id: m.id, owner: user.id }); },
        arm: async (alarm) => void armed.set(alarm.id, user.id),
        cancel: async (id) => void armed.delete(id),
      });
      await w.remember();
    },
  };
  return w;
}

/** The preparing screen, as often as it takes. `saved` is the draft on the phone. */
async function prepare(w, saved, { chosen = true, crash } = {}) {
  const plan = planAlarm(saved, chosen, w.listed(), newId);
  if (plan.kind === "none") return "none";
  if (plan.kind === "add") {
    saved.registrationId = plan.id;
    if (!(await w.add(plan.id, crash))) return "failed";
  }
  // AlarmContext.updateAlarm: sets the same id on the phone again.
  if (plan.kind === "rearm") w.armed.set(plan.id, w.user?.id ?? "local");
  saved.alarmId = plan.id;
  return "done";
}

const once = (w, what) => {
  assert.equal(w.listed().length, 1, `${what}: listed once`);
  assert.equal(w.armed.size, 1, `${what}: armed once`);
  assert.equal([...w.armed.keys()][0], w.listed()[0].id, `${what}: the listed alarm is the armed one`);
};

test("a guest who links a login keeps the same alarm", async () => {
  const w = world();
  await w.signedIn({ id: "guest", anonymous: true });
  const saved = {};
  assert.equal(await prepare(w, saved), "done");
  // Linking keeps the id, so the per-user setup doesn't run; only the guest note is dropped.
  await noteUser(w.storage, { id: "guest", anonymous: false });
  w.user = { id: "guest", anonymous: false };
  once(w, "linked");
  assert.equal(w.listed()[0].id, saved.alarmId);
  // And after a restart, when it does run.
  await w.signedIn({ id: "guest", anonymous: false });
  once(w, "linked, restarted");
});

test("a guest who switches to an existing account takes the alarm along", async () => {
  const w = world();
  await w.signedIn({ id: "guest", anonymous: true });
  const saved = {};
  await prepare(w, saved);
  await w.signedIn({ id: "account", anonymous: false });
  once(w, "switched");
  assert.equal(w.listed()[0].owner, "account");
  await w.signedIn({ id: "account", anonymous: false });
  once(w, "switched, restarted");
});

test("with no session at all, the alarm is set on the phone and moves to the first account", async () => {
  assert.equal(alarmOwner(null, null, true), null, "still asking for a guest session");
  assert.equal(alarmOwner(null, false, true), "local");
  assert.equal(alarmOwner(null, null, false), "local");
  assert.equal(alarmOwner("guest", false, true), "guest");
  const w = world();
  const saved = {};
  assert.equal(await prepare(w, saved), "done");
  once(w, "no session");
  await w.signedIn({ id: "guest", anonymous: true });
  once(w, "guest session arrived later");
  assert.equal(w.listed()[0].id, saved.alarmId, "it keeps its id");
  await w.signedIn({ id: "account", anonymous: false });
  once(w, "then an existing account");
});

test("with permission refused nothing is listed or armed, and allowing it later sets one", async () => {
  const w = world();
  await w.signedIn({ id: "guest", anonymous: true });
  w.permitted = false;
  const saved = {};
  assert.equal(await prepare(w, saved), "failed");
  assert.deepEqual([w.listed().length, w.armed.size], [0, 0]);
  w.permitted = true;
  assert.equal(await prepare(w, saved), "done");
  once(w, "allowed later");
  const without = world();
  assert.equal(await prepare(without, {}, { chosen: false }), "none");
  assert.equal(without.armed.size, 0);
});

test("closing the app half way never leaves two", async () => {
  for (const session of [true, false]) {
    for (const crash of session ? ["saved", "armed"] : ["armed"]) {
      const w = world();
      if (session) await w.signedIn({ id: "guest", anonymous: true });
      const saved = {};
      await assert.rejects(prepare(w, saved, { crash }));
      assert.equal(await prepare(w, saved), "done");
      once(w, `closed after ${crash}`);
      assert.equal(await prepare(w, saved), "done", "and asking again changes nothing");
      once(w, "asked again");
    }
  }
});
