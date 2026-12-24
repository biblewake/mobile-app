// Onboarding's alarm, from "Set my alarm" to signed in: listed once and armed once, on every path.
// The phone and the server are in alarmWorld.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { noteUser } from "../alarm/moveAlarms.ts";
import { listedAndArmed, newId, world } from "./alarmWorld.mjs";
import { alarmOwner, planAlarm } from "./prepare.ts";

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

const once = (w, what) => listedAndArmed(w, 1, what);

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
