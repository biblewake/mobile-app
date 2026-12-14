import { test } from "node:test";
import assert from "node:assert/strict";
import { guestSessionManager } from "./guestSession.ts";

const empty = { data: { session: null }, error: null };
const signedIn = { data: { session: { access_token: "test" } }, error: null };

test("a recorder alone never creates a guest and an existing account wins", async () => {
  let reads = 0;
  const manager = guestSessionManager({
    getSession: async () => { reads++; return signedIn; },
    signInAnonymously: () => assert.fail("must not replace a user"),
  });
  assert.equal(await manager.waitForPending(), true);
  assert.equal(reads, 0);
  assert.equal(await manager.ensure(), true);
  assert.equal(await manager.ensure(), true);
  assert.equal(reads, 2);
});

test("first lesson, a remount, finish and a fast recording share one guest request", async () => {
  let complete;
  const ready = new Promise(resolve => { complete = resolve; });
  let calls = 0;
  const manager = guestSessionManager({
    getSession: async () => empty,
    signInAnonymously: () => { calls++; return ready; },
  });
  const first = manager.ensure();
  assert.equal(manager.ensure(), first);
  assert.equal(await manager.waitForPending(5), false);
  assert.equal(manager.ensure(), first);
  const recorder = manager.waitForPending();
  complete(signedIn);
  assert.equal(await recorder, true);
  assert.equal(await first, true);
  assert.equal(calls, 1);
});

test("failed session reads never trigger signup, network failures can recover", async () => {
  let attempts = 0;
  let readError = true;
  const manager = guestSessionManager({
    getSession: async () => readError ? { ...empty, error: new Error() } : empty,
    signInAnonymously: async () => {
      attempts++;
      if (attempts === 1) throw new Error();
      if (attempts === 2) return empty;
      return signedIn;
    },
  });
  assert.equal(await manager.ensure(), false);
  assert.equal(attempts, 0);
  readError = false;
  assert.equal(await manager.ensure(), false);
  assert.equal(await manager.ensure(), false);
  assert.equal(await manager.ensure(), true);
});

test("a late guest cannot replace a provider or undo sign-out", async () => {
  let finish;
  const events = [];
  const manager = guestSessionManager({
    getSession: async () => empty,
    signInAnonymously: async () => {
      await new Promise(resolve => { finish = resolve; });
      events.push("guest");
      return signedIn;
    },
  });
  const first = manager.ensure();
  const provider = manager.changeIdentity(async () => {
    assert.equal(await manager.ensure(), false);
    events.push("provider");
    return true;
  });
  await Promise.resolve();
  assert.equal(await manager.ensure(), false);
  assert.deepEqual(events, []);
  finish();
  assert.equal(await first, true);
  assert.equal(await provider, true);
  assert.deepEqual(events, ["guest", "provider"]);
});

test("identity changes fail closed on timeout and can be retried after signup", async () => {
  let finish;
  const manager = guestSessionManager({
    getSession: async () => empty,
    signInAnonymously: () => new Promise(resolve => { finish = resolve; }),
  });
  const first = manager.ensure();
  assert.equal(await manager.changeIdentity(() => assert.fail("too early"), 5), false);
  finish(empty);
  await first;
  assert.equal(await manager.changeIdentity(async () => true), true);
});
