// Whose practice it is (reward settlement contract 1.10.0): waiting practice is only ever sent, shown
// and counted for the person who did it. The app's own queue, person and transport, on a made-up phone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPersonKeeper } from "../../features/settlement/person.ts";
import { createSettlementQueue } from "../../features/settlement/queue.ts";
import { createSettlementTransport } from "../../features/settlement/transport.ts";
import { isAnonymousUser, MOVE_KEYS } from "../alarm/moveAlarms.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

/** `disk` survives a restart; `server` records who each session was counted for. */
function phone({ disk = { queue: null, person: null, session: null }, server = [], online = true } = {}) {
  const p = { disk, server, online, clock: 0, events: [], gate: null, loseAnswer: false };
  const transport = createSettlementTransport({
    session: async () => (disk.session ? { userId: disk.session, token: `token-${disk.session}` } : null),
    call: async (_rpc, request, token) => {
      if (p.gate) await p.gate;
      if (!p.online) throw new Error("offline");
      server.push([request.activitySessionId, token.slice("token-".length)]);
      if (p.loseAnswer) throw new Error("answer lost");
      return { status: "settled", activitySessionId: request.activitySessionId };
    },
  });
  p.queue = createSettlementQueue({
    storage: { load: async () => disk.queue, save: async (v) => { disk.queue = v; } },
    transport, now: () => p.clock, random: () => 1,
  });
  p.queue.subscribe((e) => p.events.push(e));
  p.person = createPersonKeeper({
    storage: { load: async () => disk.person, save: async (v) => { disk.person = v; }, clear: async () => { disk.person = null; } },
    session: async () => disk.session,
    onChange: (id) => p.queue.setPerson(id),
  });
  // As in features/settlement/index.ts and context/AuthContext.tsx.
  p.start = async () => {
    await p.person.ready();
    await p.queue.flush();
    if (disk.session) await p.signIn(disk.session);
  };
  p.signIn = async (id) => {
    disk.session = id;
    void p.person.seen(id);
    await p.queue.flush({ signedIn: true });
  };
  p.expire = () => { disk.session = null; };
  p.leave = async (drop) => {
    const id = disk.session;
    disk.session = null;
    await p.person.forget();
    if (drop) await p.queue.drop(id);
  };
  p.practise = async (id) => p.queue.settle({ activitySessionId: id, activityType: "lesson" }, await p.person.current());
  p.waiting = () => p.queue.pending().map((e) => e.activitySessionId);
  p.stored = () => JSON.parse(disk.queue).entries.map((e) => [e.request.activitySessionId, e.owner]);
  return p;
}

test("A's session expires and B signs in: B gets nothing of A's, and A's is sent when A returns", async () => {
  const p = phone();
  await p.signIn("A");
  p.online = false;
  await p.practise("before");
  p.expire();
  await p.practise("after");
  assert.deepEqual(p.stored(), [["before", "A"], ["after", "A"]], "still A's after the session expired");
  assert.deepEqual(p.waiting(), ["before", "after"], "and shown as waiting");
  p.online = true;
  p.events.length = 0;
  await p.signIn("B");
  await p.queue.flush({ all: true });
  assert.deepEqual(p.server, []);
  assert.deepEqual(p.waiting(), [], "B is not told anything is waiting, and could switch");
  assert.deepEqual(p.queue.mine(), []);
  assert.equal(p.queue.nextDueInMs(), null, "no timer runs for it either");
  assert.ok(p.events.every((e) => e.type === "pending" && e.pending.length === 0));
  await p.practise("b");
  await p.signIn("A");
  assert.deepEqual(p.server, [["b", "B"], ["before", "A"], ["after", "A"]]);
  assert.deepEqual(p.stored(), []);
});

test("it holds across a restart, with the session still expired", async () => {
  const first = phone();
  await first.signIn("A");
  first.expire();
  const second = phone({ disk: first.disk, server: first.server });
  await second.start();
  await second.practise("offline-morning");
  assert.deepEqual(second.stored(), [["offline-morning", "A"]]);
  const third = phone({ disk: first.disk, server: first.server });
  third.disk.session = "B";
  await third.start();
  assert.deepEqual(third.server, []);
  assert.deepEqual(third.waiting(), []);
  await third.signIn("A");
  assert.deepEqual(third.server, [["offline-morning", "A"]]);
});

test("a change of account in the middle of a flush sends nothing for the wrong person", async () => {
  const p = phone({ online: false });
  await p.signIn("A");
  for (const id of ["one", "two", "three"]) await p.practise(id);
  p.online = true;
  let open;
  p.gate = new Promise((r) => { open = r; });
  const flush = p.queue.flush({ all: true });
  await tick();
  const signedIn = p.signIn("B"); // "one" has left, with A's token
  p.events.length = 0;
  open();
  await Promise.all([flush, signedIn]);
  assert.deepEqual(p.server, [["one", "A"]]);
  assert.ok(!p.events.some((e) => e.type === "settled"), "B sees no result of A's");
  p.gate = null;
  await p.signIn("A");
  assert.deepEqual(p.server, [["one", "A"], ["two", "A"], ["three", "A"]]);
});

test("the transport checks the session itself, even before the queue has heard of a change", async () => {
  const p = phone({ online: false });
  await p.signIn("A");
  await p.practise("one");
  p.online = true;
  p.disk.session = "B"; // no event yet: the queue still thinks this is A's phone
  await p.queue.flush({ all: true });
  assert.deepEqual(p.server, []);
  assert.deepEqual(p.stored(), [["one", "A"]]);
  // Practice of nobody waits for the same news.
  let asked = 0;
  const transport = createSettlementTransport({ session: async () => ({ userId: "B", token: "t" }), call: async () => { asked += 1; } });
  assert.equal((await transport.send("rpc", { activitySessionId: "x" }, null)).error, "not_authenticated");
  assert.equal(asked, 0);
});

test("someone signing in during another flush has their own practice sent at once", async () => {
  const p = phone({ online: false });
  await p.signIn("B");
  await p.practise("b");
  await p.signIn("A");
  await p.practise("a");
  p.online = true;
  let open;
  p.gate = new Promise((r) => { open = r; });
  const flush = p.queue.flush({ all: true });
  await tick();
  const signedIn = p.signIn("B");
  open();
  await Promise.all([flush, signedIn]);
  assert.deepEqual(p.server, [["a", "A"], ["b", "B"]]);
});

test("practice before any session goes to the first person, and to nobody after them", async () => {
  const p = phone();
  await p.practise("early");
  assert.deepEqual(p.stored(), [["early", null]]);
  assert.deepEqual(p.waiting(), ["early"]);
  p.loseAnswer = true;
  await p.signIn("A"); // counted for A, but the phone never hears it
  p.loseAnswer = false;
  assert.deepEqual(p.stored(), [["early", "A"]]);
  p.expire();
  p.clock += 3_600_000;
  await p.signIn("B");
  assert.deepEqual(p.server, [["early", "A"]], "not sent again for B");
});

test("signing out on purpose: what comes next is not theirs, what was waiting still is", async () => {
  const p = phone({ online: false });
  await p.signIn("A");
  await p.practise("a");
  await p.leave(false);
  assert.equal(p.disk.person, null);
  await p.practise("later");
  assert.deepEqual(p.stored(), [["a", "A"], ["later", null]]);
  p.online = true;
  await p.signIn("B");
  assert.deepEqual(p.server, [["later", "B"]]);
  await p.signIn("A");
  assert.deepEqual(p.server, [["later", "B"], ["a", "A"]]);
});

test("a deleted account's and a signed-out guest's practice is dropped, nobody else's", async () => {
  const p = phone({ online: false });
  await p.signIn("A");
  await p.practise("a");
  await p.signIn("guest");
  await p.practise("g");
  await p.leave(true);
  assert.deepEqual(p.stored(), [["a", "A"]]);
});

test("dropping while a request is on its way doesn't bring it back", async () => {
  const p = phone();
  await p.signIn("guest");
  let open;
  p.gate = new Promise((r) => { open = r; });
  const settling = p.practise("g");
  await tick();
  await p.leave(true);
  p.online = false;
  open();
  await settling;
  assert.deepEqual(p.stored(), []);
});

test("linking keeps the user id, so waiting practice is sent as before", async () => {
  const p = phone({ online: false });
  await p.signIn("guest");
  await p.practise("g");
  p.online = true;
  await p.signIn("guest");
  p.clock += 3_600_000;
  await p.queue.flush();
  assert.deepEqual(p.server, [["g", "guest"]]);
});

test("only a guest who is still one counts as a guest at sign-out", async () => {
  const store = new Map([[MOVE_KEYS.anonymous, "guest"]]);
  const storage = { getItem: async (k) => store.get(k) ?? null };
  assert.equal(await isAnonymousUser(storage, "guest"), true);
  assert.equal(await isAnonymousUser(storage, null), false);
  store.clear(); // linking removes the note, even if the session couldn't be refreshed
  assert.equal(await isAnonymousUser(storage, "guest"), false);
  assert.equal(await isAnonymousUser({ getItem: async () => { throw new Error("disk"); } }, "guest"), false, "unknown: keep the practice");
});

const OLD_ENTRY = { request: { activitySessionId: "old", activityType: "lesson" }, queuedAtUtc: "2026-12-20T08:00:00.000Z", attempts: 3, nextAttemptAtMs: 0, waitingForSignIn: false, lastError: "network" };

test("entries stored by an older version have no owner, and go to whoever's session is open", async () => {
  const disk = { queue: JSON.stringify({ version: 1, entries: [OLD_ENTRY], delivered: ["x"] }), person: null, session: "A" };
  const p = phone({ disk, online: false });
  await p.start();
  assert.deepEqual(p.stored(), [["old", "A"]]);
  p.online = true;
  p.clock += 3_600_000;
  await p.queue.flush();
  assert.deepEqual(p.server, [["old", "A"]]);
});

test("the installed version can still read what is stored now", async () => {
  const p = phone({ online: false });
  await p.signIn("A");
  await p.practise("one");
  const stored = JSON.parse(p.disk.queue);
  assert.equal(stored.version, 1);
  const { owner, ...rest } = stored.entries[0];
  assert.equal(owner, "A");
  assert.deepEqual(Object.keys(rest).sort(), Object.keys(OLD_ENTRY).sort());
});

test("finishing an activity never waits long for a slow session", async () => {
  const keeper = createPersonKeeper({ storage: { load: async () => null, save: async () => {}, clear: async () => {} }, session: () => new Promise(() => {}), onChange: () => {}, waitMs: 20 });
  assert.equal(await keeper.current(), null);
  // Someone known is answered from the phone, without asking for the session at all.
  const known = createPersonKeeper({ storage: { load: async () => "A", save: async () => {}, clear: async () => {} }, session: () => assert.fail("asked"), onChange: () => {} });
  assert.equal(await known.current(), "A");
});

test("the app wires it up: owner taken first, the checked token used, screens see only their own", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const index = read("../../features/settlement/index.ts");
  assert.match(index, /startSettlementSync\(\);\s*const owner = await person\.current\(\);\s*const request = buildRequest/);
  assert.match(index, /setHeader\("Authorization", `Bearer \$\{token\}`\)/);
  assert.match(index, /if \(session\) void person\.seen\(session\.user\.id\);[\s\S]*?flush\(\{ signedIn: true \}\)/);
  assert.doesNotMatch(index, /queue\.entries\(\)/);
  const auth = read("../../context/AuthContext.tsx");
  assert.match(auth, /isAnonymousUser\(AsyncStorage, userId\)[\s\S]*?await clearIdentity\(\);[\s\S]*?await leavePerson\(userId, \{ drop: deleted \|\| guest \}\)/);
  assert.match(read("../../app/me/settings/index.tsx"), /rpc\("delete_user"\);\s*if \(error\) throw error;\s*await signOut\(\{ deleted: true \}\)/);
});
