// "Save your progress" and "Sign in" in Settings: what is offered, that nothing is lost by a switch,
// and that the alarms stay listed once and armed once.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountOffer } from "../../features/settings/panelRules.ts";
import { createSettlementQueue } from "../../features/settlement/queue.ts";
import { noteUser } from "../alarm/moveAlarms.ts";
import { beforeSwitch, linkGuest } from "./accountLink.ts";
import { listedAndArmed, newId, world } from "./alarmWorld.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("guests can save, signed-out people can sign in, members are offered nothing", () => {
  const offer = (user, more) => accountOffer({ loading: false, savedId: null, user, ...more });
  assert.equal(offer({ id: "g", is_anonymous: true }), "save");
  assert.equal(offer(null), "signIn");
  assert.equal(offer({ id: "m", is_anonymous: false }), null);
  assert.equal(offer({ id: "m" }), null);
  assert.equal(offer(null, { loading: true }), null, "not known yet");
  assert.equal(offer({ id: "g", is_anonymous: true }, { savedId: "g" }), null, "linked just now");
  assert.equal(offer({ id: "g2", is_anonymous: true }, { savedId: "g" }), "save", "a later guest is not saved");
});

/** A guest of several weeks: three alarms. */
async function longTimeGuest() {
  const w = world();
  await w.signedIn({ id: "guest", anonymous: true });
  for (let i = 0; i < 3; i += 1) await w.add(newId());
  return w;
}
const link = (w, reply) => linkGuest({
  current: async () => w.user,
  link: async () => reply,
  adopt: async () => {
    await noteUser(w.storage, { id: w.user.id, anonymous: false });
    w.user = { ...w.user, anonymous: false };
  },
});

test("linking from Settings leaves every alarm listed once and armed once, under the same id", async () => {
  const w = await longTimeGuest();
  const before = w.listed().map((a) => a.id);
  assert.equal(await link(w, { userId: "guest", error: null }), "linked");
  listedAndArmed(w, 3, "linked");
  await w.signedIn({ id: "guest", anonymous: false });
  listedAndArmed(w, 3, "linked, restarted");
  assert.deepEqual(w.listed().map((a) => a.id), before);
});

test("a refused link, or one that already has an account, leaves the guest and the alarms alone", async () => {
  for (const [reply, result] of [
    [{ userId: null, error: { code: "manual_linking_disabled" } }, "refused"],
    [{ userId: null, error: { code: "identity_already_exists" } }, "exists"],
    [{ userId: "someone-else", error: null }, "refused"],
  ]) {
    const w = await longTimeGuest();
    assert.equal(await link(w, reply), result);
    assert.deepEqual(w.user, { id: "guest", anonymous: true });
    listedAndArmed(w, 3, result);
  }
});

test("switching account, and signing in with alarms only on the phone, bring each alarm once", async () => {
  const guest = await longTimeGuest();
  await guest.signedIn({ id: "account", anonymous: false });
  listedAndArmed(guest, 3, "switched");
  await guest.signedIn({ id: "account", anonymous: false });
  listedAndArmed(guest, 3, "switched, restarted");
  const nobody = world();
  await nobody.add(newId());
  await nobody.add(newId());
  await nobody.signedIn({ id: "account", anonymous: false });
  listedAndArmed(nobody, 2, "signed in");
});

// ── Practice still waiting to be sent ────────────────────────────────────────

const lesson = (id) => ({ activitySessionId: id, activityType: "lesson" });
function waitingQueue({ online = false, broken = false } = {}) {
  const phone = { online, broken, clock: 0, sentFor: [], user: "guest", signedInAs: null };
  const queue = createSettlementQueue({
    storage: { load: async () => { if (phone.broken) throw new Error("disk"); return null; }, save: async () => {} },
    transport: { send: async (_rpc, request) => {
      if (!phone.online) throw new Error("offline");
      phone.sentFor.push(phone.user);
      return { status: "settled", activitySessionId: request.activitySessionId };
    } },
    now: () => phone.clock, random: () => 1,
  });
  // features/settlement sendPending(), without its time limit.
  phone.allSent = async () => { await queue.load(); await queue.flush({ all: true }); return queue.pending().length === 0; };
  phone.leave = (leaving = true) => beforeSwitch(leaving, phone.allSent, async () => { phone.user = "account"; return "existing"; });
  return { phone, queue };
}

test("a guest never switches while practice is waiting, however often they try", async () => {
  const { phone, queue } = waitingQueue();
  await queue.settle(lesson("a"));
  await queue.settle(lesson("b"));
  for (let i = 0; i < 8; i += 1) assert.equal(await phone.leave(), "queued");
  assert.equal(phone.user, "guest");
  // Back online: sent at once, for the guest, although the next automatic retry is minutes away.
  assert.ok(queue.nextDueInMs() > 60_000);
  phone.online = true;
  assert.equal(await phone.leave(), "existing");
  assert.deepEqual(phone.sentFor, ["guest", "guest"]);
});

test("a queue that can't be read counts as waiting, and is read again next time", async () => {
  const { phone } = waitingQueue({ online: true, broken: true });
  assert.equal(await phone.leave(), "queued");
  phone.broken = false;
  assert.equal(await phone.leave(), "existing");
});

test("someone signed out can sign in with practice waiting: nothing could send it before", async () => {
  const { phone, queue } = waitingQueue();
  await queue.settle(lesson("a"));
  assert.equal(await phone.leave(false), "existing");
  assert.equal(queue.pending().length, 1, "it is still there, for the account they opened");
});

test("every way into another account asks first, from Settings and from onboarding alike", () => {
  const step = read("../../features/onboarding/account/AccountStep.tsx");
  assert.match(step, /beforeSwitch\(leaving, sendPending, \(\) => signInProvider\(chosen\)\)/);
  assert.match(step, /beforeSwitch\(leaving, sendPending, \(\) => send\(login\.email, false\)\)/);
  assert.match(step, /beforeSwitch\(leaving && !linking, sendPending, \(\) => checkCode\(/);
  assert.equal(step.match(/signInProvider\(/g).length, 1);
  assert.equal(step.match(/checkCode\(/g).length, 1);
});

test("Settings keeps the account screen outside the part that starts again for another user", () => {
  const page = read("../../app/me/settings/index.tsx");
  const outer = page.slice(page.indexOf("export default function"), page.indexOf("type Notice"));
  assert.ok(outer.indexOf("<AccountStep") > 0 && outer.indexOf("<AccountStep") < outer.indexOf("<Settings key="));
  assert.doesNotMatch(outer, /<AccountStep[^>]*key=/);
});

test("the guest sign-out warning offers saving first, then signing out, then cancel", () => {
  const dialog = read("../../features/settings/GuestSignOut.tsx");
  assert.match(dialog, /confirmLabel=\{t\("settingsAccount\.save\.title"\)\} onConfirm=\{onSave\}\s*other=\{\{ label: t\("settingsAccount\.outAnyway"\), onPress: onSignOut \}\}\s*cancelLabel=/);
  const page = read("../../app/me/settings/index.tsx");
  assert.match(page, /offer === "save" \? setLeaving\(true\)/);
  assert.match(page, /onSave=\{[^}]*openAccount\("save"\)[^}]*\}/);
  const kit = read("../../components/ui/ConfirmDialog.tsx").split(") : (")[1];
  assert.ok(kit.indexOf("onConfirm") < kit.indexOf("other.onPress") && kit.indexOf("other.onPress") < kit.indexOf("onCancel"));
});
