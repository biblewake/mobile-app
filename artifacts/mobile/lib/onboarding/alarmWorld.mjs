// Test helper, shared by prepare.test.mjs and settingsAccount.test.mjs.
import assert from "node:assert/strict";
import { MOVE_KEYS, moveAlarms, noteUser } from "../alarm/moveAlarms.ts";

const ALARM = { hour: 6, minute: 30 };
export const uuid = (n) => `0000000${n}-0000-4000-8000-000000000000`;
let made = 0;
export const newId = () => uuid((made += 1));

/** A phone and a server made of maps, with the app's own account move between them. */
export function world() {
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

/** Everything in the list is armed exactly once under its own id, and nothing else is. */
export const listedAndArmed = (w, count, what) => {
  const ids = w.listed().map((a) => a.id).sort();
  assert.equal(ids.length, count, `${what}: listed once`);
  assert.deepEqual([...w.armed.keys()].sort(), ids, `${what}: the listed alarms are the armed ones`);
};
