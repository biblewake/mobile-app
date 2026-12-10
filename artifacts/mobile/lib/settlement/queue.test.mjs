// The client settlement module (BW-G2-10): features/settlement/requests.ts and queue.ts,
// against the reward settlement contract's client rules: durable before any network call,
// the same body on every retry, retry with backoff, replays delivered once, not_authenticated
// keeps the request queued, non-retryable rejections drop it.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { buildRequest, rpcFor } from "../../features/settlement/requests.ts";
import { backoffMs, createSettlementQueue, DELIVERED_MEMORY } from "../../features/settlement/queue.ts";
import { SETTLEMENT_FUNCTIONS, SETTLEMENT_SCHEMA_VERSION } from "../contracts/reward-settlement.ts";

const INSTALL = "c41e0000-2222-4a5b-8c6d-000000000002";
const T0 = Date.parse("2026-12-08T12:34:00Z");

function ctx(nowMs = T0) {
  return { installationId: INSTALL, appVersion: "2.0.0", deviceTimeZone: "America/Chicago", nowMs };
}

function lessonBody(id = randomUUID()) {
  return {
    activitySessionId: id,
    startedAtUtc: "2026-12-08T12:30:00.000Z",
    completedAtUtc: "2026-12-08T12:34:00.000Z",
    passagePath: "rooted-in-the-word/unit-01/1jn-4-19",
    contentVersionRef: "rooted-in-the-word/unit-01@1",
    edition: "engwebp",
    completed: true,
    exercisesCompleted: 6,
    exercisesTotal: 6,
    hintsUsed: 0,
    unaidedRecallScore: 0.9,
  };
}

const lesson = (id) => buildRequest("lesson", lessonBody(id), ctx());

function memoryStorage(initial = null) {
  let value = initial;
  return {
    load: async () => value,
    save: async (v) => {
      value = v;
    },
    peek: () => (value ? JSON.parse(value) : null),
  };
}

function settled(request, extra = {}) {
  return {
    status: "settled",
    activitySessionId: request.activitySessionId,
    replayed: false,
    localDate: "2026-12-08",
    timeZone: request.deviceTimeZone,
    rewarded: true,
    notRewardedReason: null,
    award: [{ source: request.activityType, xp: 30, energy: 20 }],
    milestones: [],
    balances: { xpTotal: 30, level: 1, energy: 20, energyCap: 60 },
    streak: { current: 1, longest: 1, activeDaysTotal: 1, lastActiveLocalDate: "2026-12-08", status: "active_today", graceAvailable: 1, asOfLocalDate: "2026-12-08" },
    companion: { activeDaysTotal: 1, growthStage: 0 },
    settledAtUtc: "2026-12-08T12:34:01.000Z",
    serverNowUtc: "2026-12-08T12:34:01.000Z",
    ...extra,
  };
}

const rejected = (request, error) => ({
  status: "rejected",
  activitySessionId: request.activitySessionId,
  error,
  retryable: error === "not_authenticated" || error === "server_error",
});

/** A transport that answers from a script of functions (request -> response | throw). */
function scriptedTransport(script) {
  const sent = [];
  return {
    sent,
    send: async (rpc, request) => {
      sent.push({ rpc, request: structuredClone(request) });
      const step = script.length > 1 ? script.shift() : script[0];
      return step(request);
    },
  };
}

const offline = () => {
  throw new Error("network down");
};

function makeQueue({ storage = memoryStorage(), transport, clock = { t: T0 } } = {}) {
  const queue = createSettlementQueue({ storage, transport, now: () => clock.t, random: () => 1, baseDelayMs: 1000, maxDelayMs: 60_000 });
  return { queue, storage, clock };
}

const withoutSentAt = ({ clientSentAtUtc: _ignored, ...rest }) => rest;

// ── Request builders ────────────────────────────────────────────────────────

test("buildRequest fills every common field and nothing the server computes", () => {
  const body = lessonBody();
  const request = buildRequest("lesson", body, ctx());
  assert.equal(request.schemaVersion, SETTLEMENT_SCHEMA_VERSION);
  assert.equal(request.activityType, "lesson");
  assert.equal(request.installationId, INSTALL);
  assert.equal(request.deviceTimeZone, "America/Chicago");
  assert.equal(request.appVersion, "2.0.0");
  assert.equal(request.clientCreatedAtUtc, "2026-12-08T12:34:00.000Z");
  assert.equal(request.clientSentAtUtc, request.clientCreatedAtUtc);
  for (const [k, v] of Object.entries(body)) assert.deepEqual(request[k], v, k);
  for (const forbidden of ["localDate", "xp", "xpTotal", "energy", "streak", "level"]) assert.ok(!(forbidden in request), forbidden);
});

test("buildRequest refuses malformed ids; every activity type has its RPC", () => {
  assert.throws(() => buildRequest("lesson", lessonBody("NOT-A-UUID"), ctx()), /UUIDv4/);
  assert.throws(() => buildRequest("lesson", lessonBody(randomUUID().toUpperCase()), ctx()), /UUIDv4/);
  assert.throws(() => buildRequest("lesson", lessonBody(), { ...ctx(), installationId: "x" }), /installationId/);
  for (const [kind, rpc] of Object.entries(SETTLEMENT_FUNCTIONS)) assert.equal(rpcFor(kind), rpc);
});

// ── The queue ───────────────────────────────────────────────────────────────

test("a request is stored before any network call", async () => {
  const storage = memoryStorage();
  let storedAtSend = null;
  const transport = {
    send: async (_rpc, request) => {
      storedAtSend = storage.peek();
      return settled(request);
    },
  };
  const { queue } = makeQueue({ storage, transport });
  const request = lesson();
  const outcome = await queue.settle(request);
  assert.equal(outcome.status, "settled");
  assert.deepEqual(storedAtSend.entries.map((e) => e.request.activitySessionId), [request.activitySessionId]);
  assert.deepEqual(storage.peek().entries, [], "removed once settled");
});

test("offline: pending, kept across a restart, then settled with the same body", async () => {
  const storage = memoryStorage();
  const clock = { t: T0 };
  const first = makeQueue({ storage, transport: scriptedTransport([offline]), clock });
  const request = lesson();
  const outcome = await first.queue.settle(request);
  assert.deepEqual(
    { status: outcome.status, activitySessionId: outcome.activitySessionId, activityType: outcome.activityType, attempts: outcome.attempts },
    { status: "pending", activitySessionId: request.activitySessionId, activityType: "lesson", attempts: 1 },
  );

  // The app restarts the next morning, back online.
  clock.t = T0 + 20 * 3600_000;
  const transport = scriptedTransport([(r) => settled(r)]);
  const second = makeQueue({ storage, transport, clock });
  const events = [];
  second.queue.subscribe((e) => events.push(e));
  assert.equal((await second.queue.load(), second.queue.pending().length), 1);
  await second.queue.flush();
  assert.equal(transport.sent.length, 1);
  const resent = transport.sent[0].request;
  assert.deepEqual(withoutSentAt(resent), withoutSentAt(request), "the original body, unchanged");
  assert.equal(resent.clientSentAtUtc, new Date(clock.t).toISOString(), "only clientSentAtUtc is new");
  assert.ok(events.some((e) => e.type === "settled" && e.firstDelivery));
  assert.deepEqual(second.queue.pending(), []);
});

test("retries back off exponentially and stop at the cap; every attempt sends the same body", async () => {
  const transport = scriptedTransport([offline]);
  const { queue, clock } = makeQueue({ transport });
  const request = lesson();
  await queue.settle(request);
  const delays = [];
  for (let i = 0; i < 9; i += 1) {
    const due = queue.nextDueInMs();
    delays.push(due);
    await queue.flush(); // not due yet: nothing is sent
    clock.t += due;
    await queue.flush();
  }
  assert.deepEqual(delays.slice(0, 7), [1000, 2000, 4000, 8000, 16000, 32000, 60000]);
  assert.equal(delays[8], 60000, "capped");
  assert.equal(transport.sent.length, 10, "one attempt per due time, none early");
  const bodies = new Set(transport.sent.map((s) => JSON.stringify(withoutSentAt(s.request))));
  assert.equal(bodies.size, 1);
  assert.equal(backoffMs(1, 0, 1000, 60000), 500, "jitter scales down to half");
});

test("server_error retries; a non-retryable rejection is dropped and reported once", async () => {
  const transport = scriptedTransport([(r) => rejected(r, "server_error"), (r) => rejected(r, "unknown_content")]);
  const { queue, clock } = makeQueue({ transport });
  const events = [];
  queue.subscribe((e) => events.push(e));
  const request = lesson();
  assert.equal((await queue.settle(request)).status, "pending");
  assert.equal(queue.entries()[0].lastError, "server_error");
  clock.t += queue.nextDueInMs();
  await queue.flush();
  assert.deepEqual(queue.pending(), []);
  assert.deepEqual(events.filter((e) => e.type === "rejected").map((e) => e.response.error), ["unknown_content"]);
  await queue.flush();
  assert.equal(transport.sent.length, 2, "never retried after a final rejection");
});

test("not_authenticated keeps the request queued until a sign-in, without backing off", async () => {
  let signedIn = false;
  const transport = scriptedTransport([(r) => (signedIn ? settled(r) : rejected(r, "not_authenticated"))]);
  const { queue, clock } = makeQueue({ transport });
  const outcome = await queue.settle(lesson());
  assert.equal(outcome.status, "pending");
  assert.equal(queue.entries()[0].waitingForSignIn, true);
  assert.equal(queue.nextDueInMs(), null, "no timer while waiting for a sign-in");
  clock.t += 3600_000;
  await queue.flush();
  assert.equal(transport.sent.length, 1, "a plain flush doesn't resend it");
  signedIn = true;
  await queue.flush({ signedIn: true });
  assert.equal(transport.sent.length, 2);
  assert.deepEqual(queue.pending(), []);
});

test("replays: a resent session is delivered once; queueing it twice keeps the original body", async () => {
  const transport = scriptedTransport([offline, (r) => settled(r), (r) => settled(r, { replayed: true, milestones: [] })]);
  const { queue, clock } = makeQueue({ transport });
  const request = lesson();
  await queue.settle(request);
  // The app queues the same session again with a different body: the first body wins.
  const again = await queue.settle({ ...request, hintsUsed: 9 });
  assert.equal(transport.sent[1].request.hintsUsed, 0, "the stored body was sent, not the new one");
  assert.equal(again.status, "settled", "the second call attempted the stored body at once");
  assert.equal(again.firstDelivery, true);
  // The response was lost on the device; the same session is sent again and replayed.
  clock.t += 1000;
  const replay = await queue.settle(request);
  assert.equal(replay.status, "settled");
  assert.equal(replay.response.replayed, true);
  assert.equal(replay.firstDelivery, false, "reactions play once per session");
});

test("concurrent flushes and settles send each session once at a time", async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const transport = {
    sent: 0,
    send: async (_rpc, request) => {
      transport.sent += 1;
      await gate;
      return settled(request);
    },
  };
  const { queue } = makeQueue({ transport });
  const request = lesson();
  const a = queue.settle(request);
  await new Promise((r) => setTimeout(r, 0));
  const b = queue.flush();
  const c = queue.settle(request);
  release();
  const [outA, , outC] = await Promise.all([a, b, c]);
  assert.equal(transport.sent, 1);
  assert.equal(outA.status, "settled");
  assert.deepEqual(outC, outA, "the second settle shares the attempt in flight");
});

test("unreadable storage starts an empty queue; delivered ids are bounded", async () => {
  const { queue } = makeQueue({ storage: memoryStorage("{not json"), transport: scriptedTransport([(r) => settled(r)]) });
  await queue.load();
  assert.deepEqual(queue.pending(), []);
  const storage = memoryStorage();
  const many = makeQueue({ storage, transport: scriptedTransport([(r) => settled(r)]) });
  for (let i = 0; i < DELIVERED_MEMORY + 20; i += 1) await many.queue.settle(lesson());
  assert.equal(storage.peek().delivered.length, DELIVERED_MEMORY);
});

test("a listener that throws never breaks the queue", async () => {
  const { queue } = makeQueue({ transport: scriptedTransport([(r) => settled(r)]) });
  queue.subscribe(() => {
    throw new Error("listener bug");
  });
  assert.equal((await queue.settle(lesson())).status, "settled");
});
