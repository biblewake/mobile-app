import test from "node:test";
import assert from "node:assert/strict";
import { addConfirmed, confessHome, dayCredit, deviceDate, parseConfessDay, sessionBefore, sessionDay, waitingConfessions } from "./confessionDay.ts";

const items = ["a", "b", "c", "d"].map((slug) => ({ slug, path: "unit/" + slug }));
const three = items.slice(0, 3);
const none = new Set();

test("the home resumes at the next item and counts only what the server confirmed", () => {
  assert.deepEqual(confessHome(three, none, none), { done: 0, waiting: 0, session: three, before: [], state: "start" });

  const resumed = confessHome(three, new Set(["unit/a"]), none);
  assert.deepEqual([resumed.done, resumed.state, resumed.session, resumed.before], [1, "resume", [items[1], items[2]], [items[0]]]);

  // One confirmed, one finished offline: resume at the third, still "1 of 3".
  const mixed = confessHome(three, new Set(["unit/a"]), new Set(["unit/b"]));
  assert.deepEqual([mixed.done, mixed.waiting, mixed.session, mixed.before.length], [1, 1, [items[2]], 2]);
});

test("unknown progress stays unknown, and queued items are not asked for again", () => {
  const offline = confessHome(three, null, new Set(["unit/b"]));
  assert.deepEqual([offline.done, offline.waiting, offline.state], [null, 1, "resume"]);
  assert.deepEqual(offline.session, [items[0], items[2]]);
});

test("a finished session offers all three again from the start", () => {
  const all = new Set(three.map((p) => p.path));
  const done = confessHome(three, all, none);
  assert.deepEqual([done.done, done.state, done.session, done.before], [3, "complete", three, []]);
  const queued = confessHome(three, none, all);
  assert.deepEqual([queued.done, queued.waiting, queued.state], [0, 3, "complete"]);
  // An item both confirmed and still queued isn't "waiting".
  assert.equal(confessHome(three, all, new Set(["unit/a"])).waiting, 0);
  // Practice outside today's three changes nothing here.
  assert.equal(confessHome(three, new Set(["unit/d"]), none).state, "start");
  assert.equal(confessHome([], none, none).state, "start");
});

test("only this date's queued confessions wait", () => {
  const at = new Date(2026, 11, 24, 23, 30);
  const date = deviceDate(at);
  assert.equal(date, "2026-12-24");
  const row = { activityType: "confession", completed: true, completedAtUtc: at.toISOString(), passagePath: "unit/a" };
  const requests = [row, row, { ...row, passagePath: "unit/b", activityType: "lesson" }, { ...row, passagePath: "unit/c", completed: false },
    { ...row, passagePath: "unit/d", completedAtUtc: new Date(2026, 11, 23, 12).toISOString() }, { ...row, passagePath: undefined }];
  assert.deepEqual([...waitingConfessions(requests, date)], ["unit/a"]);
});

test("the kept day is dropped on another date or when unreadable, and grows by settled items", () => {
  const first = addConfirmed(null, { localDate: "2026-12-24", path: "unit/a", dayActive: true });
  const second = addConfirmed(first, { localDate: "2026-12-24", path: "unit/a", dayActive: false });
  assert.deepEqual(second, { date: "2026-12-24", paths: ["unit/a"], dayActive: true });
  assert.deepEqual(parseConfessDay(JSON.stringify(second), "2026-12-24"), second);
  for (const raw of [null, "", "{", "null", "[]", JSON.stringify({ date: "2026-12-24" })]) assert.equal(parseConfessDay(raw, "2026-12-24"), null);
  assert.equal(parseConfessDay(JSON.stringify(second), "2026-12-25"), null);
  // A late settlement for yesterday never overwrites today.
  assert.equal(addConfirmed(second, { localDate: "2026-12-23", path: "unit/b", dayActive: true }), second);
  assert.deepEqual(addConfirmed(second, { localDate: "2026-12-25", path: "unit/b", dayActive: false }), { date: "2026-12-25", paths: ["unit/b"], dayActive: false });
});

test("session links can't claim items that repeat, are unknown or exceed three", () => {
  assert.deepEqual(sessionBefore([items[2]], items, "a,b"), [items[0], items[1]]);
  for (const bad of [undefined, "", "c", "a,a", "a,b,d", "missing"]) assert.deepEqual(sessionBefore([items[2]], items, bad), []);
});

test("the day is only claimed when the server says it is active", () => {
  const settled = (localDate, last, asOf = localDate) => ({ status: "settled", response: { localDate, streak: { lastActiveLocalDate: last, asOfLocalDate: asOf } } });
  assert.equal(dayCredit(settled("2026-12-24", "2026-12-24"), false), "earned");
  assert.equal(dayCredit(settled("2026-12-24", "2026-12-24"), true), "already");
  assert.equal(dayCredit(settled("2026-12-24", null), false), "recorded");
  assert.equal(dayCredit(settled("2026-12-23", "2026-12-23", "2026-12-24"), false), "recorded");
  assert.equal(dayCredit({ status: "pending" }, true), "waiting");
  assert.equal(dayCredit({ status: "rejected" }, true), "failed");
});

test("a finished session claims the day once, and says when it already counted", () => {
  const item = (last, activeBefore) => ({ activeBefore, outcome: { status: "settled", response: { localDate: "2026-12-24", streak: { lastActiveLocalDate: last, asOfLocalDate: "2026-12-24" } } } });
  const on = "2026-12-24";
  // The first item earns the day; the next two find it active.
  assert.equal(sessionDay([item(on, false), item(on, true), item(on, true)], false), "earned");
  assert.equal(sessionDay([item(on, true), item(on, true)], false), "already");
  assert.equal(sessionDay([item(on, true)], true), "earned");
  assert.equal(sessionDay([item(null, false)], false), "recorded");
});
