// Missed alarms: claimed only from what the phone reported, for the alarm that provably produced it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { matchMissed, stillUseful, unansweredFrom } from "../../features/alarm/missed.ts";
import { occurrenceIdFor } from "../../features/alarm/occurrenceId.ts";
import { ALARM_OUTCOME_PRECEDENCE } from "../contracts/reward-settlement.ts";
import { missedToday } from "./missedToday.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const alarm = (over = {}) => ({ id: A, hour: 6, minute: 30, isPM: false, days: Array(7).fill(true), scheduleType: "scheduled", enabled: true, alarmType: "verse", verseMode: "declare", ...over });
/** 06:30 local on 24 December 2026. */
const slot = new Date(2026, 11, 24, 6, 30);
const planned = slot.toISOString().replace(".000Z", "Z");
const after = (minutes) => new Date(slot.getTime() + minutes * 60_000).toISOString();
const match = (item, alarms) => matchMissed(item, alarms, TZ, "s");

test("only a miss or an unanswered ring is a report; stopping an alarm is not", () => {
  const occurrenceId = occurrenceIdFor(A, planned);
  assert.deepEqual(unansweredFrom({ type: "missed", occurrenceId, scheduledForUtc: planned }, after(60)), { occurrenceId, scheduledForUtc: planned, atUtc: after(60) });
  assert.equal(unansweredFrom({ type: "stopped", occurrenceId, reason: "timeout", atUtc: after(10) }, "x").atUtc, after(10));
  for (const reason of ["slide", "native-ui", "alarm-cancelled", "signed-out"]) {
    assert.equal(unansweredFrom({ type: "stopped", occurrenceId, reason, atUtc: after(1) }, "x"), null, reason);
  }
  assert.equal(unansweredFrom({ type: "snoozed", occurrenceId, reringAtUtc: planned, snoozeCount: 1 }, "x"), null);
});

test("a report is matched to the alarm whose id produces that occurrence", () => {
  const item = { occurrenceId: occurrenceIdFor(A, planned), scheduledForUtc: planned, atUtc: after(60) };
  const m = match(item, [alarm({ id: B }), alarm()]);
  assert.equal(m.kind, "scripture");
  assert.equal(m.body.outcome, "missed");
  assert.equal(m.body.mode, "declare");
  assert.deepEqual(m.body.occurrence, { occurrenceId: item.occurrenceId, alarmId: A, scheduledForUtc: planned, kind: "scheduled", snoozeCount: 0 });
  assert.equal(m.body.evidence.score, null);
  assert.equal(match(item, [alarm({ id: B })]).kind, "none", "another account's alarm");
  assert.equal(match(item, [alarm({ alarmType: "normal" })]).kind, "ordinary");
  assert.equal(match({ ...item, occurrenceId: "33333333-3333-4333-8333-333333333333" }, [alarm()]).kind, "none", "a test ring");
});

test("an unanswered ring finds its planned time, after snoozes, for weekly and one-time alarms", () => {
  const ring = (minutes) => ({ occurrenceId: occurrenceIdFor(A, planned), scheduledForUtc: null, atUtc: after(minutes) });
  for (const minutes of [10, 40, 600]) {
    assert.equal(match(ring(minutes), [alarm()]).body?.occurrence.scheduledForUtc, planned, `weekly, ${minutes} min`);
    assert.equal(match(ring(minutes), [alarm({ scheduleType: "one-time", days: Array(7).fill(false), enabled: false })]).body?.occurrence.scheduledForUtc, planned, `once, ${minutes} min`);
  }
  assert.equal(match(ring(10), [alarm({ hour: 7 })]).kind, "none", "the time was changed since: not proven");
});

test("reports wait a week for their account", () => {
  const item = { occurrenceId: "o", scheduledForUtc: null, atUtc: after(0) };
  assert.equal(stillUseful(item, slot.getTime() + 6 * 86_400_000), true);
  assert.equal(stillUseful(item, slot.getTime() + 8 * 86_400_000), false);
});

test("the page needs a recorded miss today, and goes once today counts", () => {
  const rows = [{ scheduled_for: planned, outcome: "missed" }];
  const day = { localDate: "2026-12-24", dayCounts: false };
  assert.equal(missedToday(rows, day)?.getTime(), slot.getTime());
  assert.equal(missedToday(rows, { ...day, dayCounts: true }), null);
  assert.equal(missedToday(rows, { ...day, localDate: "2026-12-25" }), null);
  assert.equal(missedToday([{ scheduled_for: planned, outcome: "stopped_without_recital" }], day), null, "stopping is answering");
  assert.equal(missedToday([], day), null);
});

test("a miss is the weakest outcome, so a recital finished later replaces it", () => {
  assert.equal(ALARM_OUTCOME_PRECEDENCE.at(-1), "missed");
});

test("the ring is handled before the miss is kept, and keeping it never waits", () => {
  const root = readFileSync(new URL("../../features/alarm/useNativeRingingSession.ts", import.meta.url), "utf8");
  assert.ok(root.indexOf("report(event.ringing)") < root.indexOf("noteUnanswered(event)"));
  assert.doesNotMatch(root, /await noteUnanswered/);
});
