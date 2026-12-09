// JS occurrence ids and wall-clock planning (BW-G2-02), features/alarm/.
import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomBytes, randomUUID } from "node:crypto";

import { occurrenceIdFor, sha1, uuidv4FromBytes, uuidv5 } from "../../features/alarm/occurrenceId.ts";
import { localParts, nextOccurrences, scheduledIso, slotForRing, wallClockToUtc } from "../../features/alarm/schedule.ts";
import { occurrenceIdFor as fakeOccurrenceIdFor } from "../../lib/contracts/alarm.fake.mjs";
import {
  ALARM_OCCURRENCE_TEST_VECTORS,
  UUID_V4_PATTERN,
  UUID_V5_PATTERN,
} from "../../lib/contracts/ids.ts";

const NY = "America/New_York";

function spec(schedule, overrides = {}) {
  return {
    alarmId: "6f1c2a9e-0d3b-4c51-9a77-2b8e4f0c1d10",
    schedule,
    timeZonePolicy: "device",
    enabled: true,
    soundId: "bright_chirps",
    vibrate: true,
    snooze: { allowed: true, minutes: 9, maxCount: 3 },
    passage: null,
    challengeKey: null,
    ownerUserId: null,
    ...overrides,
  };
}

// ── ids ─────────────────────────────────────────────────────────────────────

test("occurrence ids reproduce ALARM_OCCURRENCE_TEST_VECTORS", () => {
  for (const v of ALARM_OCCURRENCE_TEST_VECTORS) {
    assert.equal(occurrenceIdFor(v.alarmId, v.scheduledForUtc), v.occurrenceId);
    assert.equal(occurrenceIdFor(v.alarmId.toUpperCase(), v.scheduledForUtc), v.occurrenceId);
  }
});

test("pure-JS SHA-1 matches node:crypto, including multi-block and non-ASCII input", () => {
  for (const text of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "a".repeat(1000), "Jean 3:16 — « Dieu »", "🕊️ dove"]) {
    const bytes = [...Buffer.from(text, "utf8")];
    assert.equal(Buffer.from(sha1(bytes)).toString("hex"), createHash("sha1").update(text, "utf8").digest("hex"), text);
  }
  for (let i = 0; i < 50; i++) {
    const bytes = [...randomBytes(i * 7)];
    assert.equal(Buffer.from(sha1(bytes)).toString("hex"), createHash("sha1").update(Buffer.from(bytes)).digest("hex"));
  }
});

test("JS ids equal the contract fake's node:crypto ids for random alarms and instants", () => {
  for (let i = 0; i < 200; i++) {
    const alarmId = randomUUID();
    const at = scheduledIso(Date.UTC(2026, 0, 1) + Math.floor(Math.random() * 4 * 365) * 86_400_000 + (i % 1440) * 60_000);
    const id = occurrenceIdFor(alarmId, at);
    assert.match(id, UUID_V5_PATTERN);
    assert.equal(id, fakeOccurrenceIdFor(alarmId, at));
  }
  // RFC 9562 appendix A.4 example: uuidv5(DNS namespace, "www.example.com").
  assert.equal(uuidv5("6ba7b810-9dad-11d1-80b4-00c04fd430c8", "www.example.com"), "2ed6657d-e927-568b-95e1-2665a8aea6a2");
});

test("test-ring ids are UUIDv4", () => {
  for (let i = 0; i < 20; i++) assert.match(uuidv4FromBytes(randomBytes(16)), UUID_V4_PATTERN);
});

// ── wall clock and DST (contract §6) ────────────────────────────────────────

test("a wall time in the spring-forward gap moves forward by the gap", () => {
  assert.equal(scheduledIso(wallClockToUtc("2027-03-14", "02:30", NY)), "2027-03-14T07:30:00Z"); // 03:30 EDT
  assert.equal(localParts(wallClockToUtc("2027-03-14", "02:30", NY), NY).time, "03:30");
  assert.equal(scheduledIso(wallClockToUtc("2027-10-03", "02:15", "Australia/Lord_Howe")), "2027-10-02T15:45:00Z"); // 30-minute gap: 02:45 LHDT
});

test("a wall time that happens twice rings once, at the earlier instant", () => {
  assert.equal(scheduledIso(wallClockToUtc("2027-11-07", "01:30", NY)), "2027-11-07T05:30:00Z"); // EDT, not EST
  assert.equal(scheduledIso(wallClockToUtc("2027-10-31", "01:30", "Europe/London")), "2027-10-31T00:30:00Z"); // BST
});

test("weekly alarms plan the next occurrence of each weekday in device-local time", () => {
  const list = nextOccurrences(spec({ kind: "weekly", weekdays: [1, 2, 3, 4, 5], localTime: "06:30" }), Date.UTC(2026, 11, 7, 12), NY);
  assert.deepEqual(list.map((o) => o.scheduledForUtc), [
    "2026-12-08T11:30:00Z",
    "2026-12-09T11:30:00Z",
    "2026-12-10T11:30:00Z",
    "2026-12-11T11:30:00Z",
    "2026-12-14T11:30:00Z",
  ]);
  for (const occ of list) {
    assert.equal(occ.occurrenceId, occurrenceIdFor(occ.alarmId, occ.scheduledForUtc));
    assert.deepEqual(occ.scheduledLocal, { date: occ.scheduledLocal.date, time: "06:30", timeZone: NY });
    assert.equal(occ.state, "pending");
    assert.equal(occ.kind, "scheduled");
  }
});

test("one-time alarms in the past and disabled or malformed alarms plan nothing", () => {
  const after = Date.UTC(2026, 11, 7, 12);
  assert.deepEqual(nextOccurrences(spec({ kind: "once", localDate: "2026-12-01", localTime: "06:30" }), after, NY), []);
  assert.deepEqual(nextOccurrences(spec({ kind: "weekly", weekdays: [1], localTime: "06:30" }, { enabled: false }), after, NY), []);
  assert.deepEqual(nextOccurrences(spec({ kind: "weekly", weekdays: [], localTime: "06:30" }), after, NY), []);
  assert.deepEqual(nextOccurrences(spec({ kind: "weekly", weekdays: [8], localTime: "06:30" }), after, NY), []);
  assert.deepEqual(nextOccurrences(spec({ kind: "weekly", weekdays: [1], localTime: "6:30" }), after, NY), []);
});

test("slotForRing finds the occurrence an AlarmKit ring belongs to, late or slightly early", () => {
  const weekly = spec({ kind: "weekly", weekdays: [2], localTime: "06:30" });
  const due = Date.UTC(2026, 11, 8, 11, 30); // Tue 06:30 EST
  const id = occurrenceIdFor(weekly.alarmId, "2026-12-08T11:30:00Z");
  assert.equal(slotForRing(weekly, due, NY).occurrenceId, id);
  assert.equal(slotForRing(weekly, due + 9 * 60_000, NY).occurrenceId, id); // snoozed re-ring, same slot
  assert.equal(slotForRing(weekly, due - 30_000, NY).occurrenceId, id); // rang a little early
  assert.equal(slotForRing(weekly, due + 3 * 86_400_000, NY).occurrenceId, id); // nearest past slot
  const once = spec({ kind: "once", localDate: "2026-12-08", localTime: "06:30" });
  assert.equal(slotForRing(once, due + 60_000, NY).occurrenceId, occurrenceIdFor(once.alarmId, "2026-12-08T11:30:00Z"));
  assert.equal(slotForRing(once, due - 3 * 3_600_000, NY), null);
});
