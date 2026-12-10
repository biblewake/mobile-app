// Me → Progress server state across refreshes (QA-03 follow-up).
import test from "node:test";
import assert from "node:assert/strict";

import { initialProgressState, nextProgressState } from "./serverState.ts";

const A = "user-a";
const B = "user-b";
const values = (streak, week = [1], insights = { n: 1 }) => ({ streak, weekActiveDays: week, insights });
const failed = { streak: null, weekActiveDays: null, insights: null };

test("a good read is ready", () => {
  const s = nextProgressState(initialProgressState(), A, values({ current: 3 }));
  assert.equal(s.status, "ready");
  assert.deepEqual(s.streak, { current: 3 });
  assert.equal(s.userId, A);
});

test("a failed refresh keeps the same user's last good values", () => {
  const good = nextProgressState(initialProgressState(), A, values({ current: 3 }));
  const s = nextProgressState(good, A, failed);
  assert.equal(s.status, "ready");
  assert.deepEqual(s.streak, { current: 3 });
  assert.deepEqual(s.weekActiveDays, [1]);
  assert.deepEqual(s.insights, { n: 1 });
});

test("sign-out clears everything", () => {
  const good = nextProgressState(initialProgressState(), A, values({ current: 3 }));
  const s = nextProgressState(good, null, values({ current: 9 }));
  assert.deepEqual(s, { userId: null, streak: null, weekActiveDays: null, insights: null, status: "signedOut" });
});

test("an account switch never shows the previous user's numbers", () => {
  const good = nextProgressState(initialProgressState(), A, values({ current: 3 }));
  const offline = nextProgressState(good, B, failed);
  assert.equal(offline.userId, B);
  assert.equal(offline.streak, null);
  assert.equal(offline.weekActiveDays, null);
  assert.equal(offline.insights, null);
  assert.equal(offline.status, "unavailable");
  // A partial read for the new user doesn't mix in the old user's other values.
  const partial = nextProgressState(good, B, { streak: { current: 0 }, weekActiveDays: null, insights: null });
  assert.equal(partial.weekActiveDays, null);
  assert.equal(partial.insights, null);
});

test("signed in but offline on the first load is unavailable, not empty", () => {
  const s = nextProgressState(initialProgressState(), A, failed);
  assert.equal(s.status, "unavailable");
});

test("a new user's zero streak is ready, not unavailable", () => {
  const s = nextProgressState(initialProgressState(), A, values({ current: 0 }, [], null));
  assert.equal(s.status, "ready");
});
