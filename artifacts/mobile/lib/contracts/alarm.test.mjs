// Native alarm contract invariants (BW-G1-05), checked against the fake in
// alarm.fake.mjs. Contract: docs/contracts/native-alarm.md.
//
// The suite runs once per platform profile. In G2 the same assertions can
// run against a JS adapter over the real native modules.
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SNOOZE_MAX_COUNT,
  DEFAULT_SNOOZE_MINUTES,
  MAX_RING_SECONDS,
  MISSED_RING_GRACE_MINUTES,
  NATIVE_ALARM_CONTRACT_VERSION,
  RINGING_SCREEN_OUTRANKS,
  STOP_MUST_NOT_DEPEND_ON,
} from "./alarm.ts";
import { createFakeNativeAlarm, occurrenceIdFor } from "./alarm.fake.mjs";
import { ALARM_OCCURRENCE_TEST_VECTORS, SCHEDULED_FOR_UTC_PATTERN, UUID_V4_PATTERN } from "./ids.ts";
import { resolveRootLayer } from "./navigation.ts";
import { accessStateFor, planRootGate } from "../rootGate.ts";

const MIN = 60_000;
// Monday 2026-12-07 12:00 UTC = 07:00 in New York (EST, UTC-5).
const MONDAY_NOON_UTC = Date.UTC(2026, 11, 7, 12, 0);
const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function spec(overrides = {}) {
  return {
    alarmId: "6f1c2a9e-0d3b-4c51-9a77-2b8e4f0c1d10",
    schedule: { kind: "weekly", weekdays: [1, 2, 3, 4, 5], localTime: "06:30" },
    timeZonePolicy: "device",
    enabled: true,
    soundId: "bright_chirps",
    vibrate: true,
    snooze: { allowed: true, minutes: DEFAULT_SNOOZE_MINUTES, maxCount: DEFAULT_SNOOZE_MAX_COUNT },
    passage: {
      passagePath: "rooted-in-the-word/unit-01/jhn-3-16",
      editionId: "engwebp",
      contentVersion: "rooted-in-the-word/unit-01@1",
      reference: { book: "JHN", chapter: 3, verse: 16 },
      text: "<verse text from the seeded engwebp database>",
      locale: "en",
    },
    challengeKey: null,
    ownerUserId: "user-1",
    ...overrides,
  };
}

/** Schedules the default alarm and lets it ring (Tue 2026-12-08 06:30 EST). */
async function ringingFixture(options = {}, overrides = {}) {
  const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, ...options });
  const result = await module.schedule(spec(overrides));
  assert.equal(result.status, "scheduled");
  fake.advanceTo(Date.UTC(2026, 11, 8, 11, 30));
  const ringing = await module.getRinging();
  assert.ok(ringing, "the alarm should be ringing");
  return { module, fake, ringing };
}

const countEvents = (fake, type) => fake.events.filter((e) => e.type === type).length;

test("contract version is declared", () => {
  assert.equal(NATIVE_ALARM_CONTRACT_VERSION, "1.0.0");
});

// ── Occurrence ids ──────────────────────────────────────────────────────────

test("occurrence ids reproduce the IDs contract test vectors", () => {
  for (const v of ALARM_OCCURRENCE_TEST_VECTORS) {
    assert.equal(occurrenceIdFor(v.alarmId, v.scheduledForUtc), v.occurrenceId);
    assert.equal(occurrenceIdFor(v.alarmId.toUpperCase(), v.scheduledForUtc), v.occurrenceId);
  }
});

test("occurrence ids are deterministic UUIDv5 values, unique per alarm and instant", () => {
  const a = occurrenceIdFor("alarm-a", "2026-12-08T11:30:00Z");
  assert.match(a, UUID_V5);
  assert.equal(a, occurrenceIdFor("alarm-a", "2026-12-08T11:30:00Z"));
  assert.notEqual(a, occurrenceIdFor("alarm-a", "2026-12-09T11:30:00Z"));
  assert.notEqual(a, occurrenceIdFor("alarm-b", "2026-12-08T11:30:00Z"));
});

// ── Gating: the root layout puts nothing the contract forbids over a ring ──

test("no gate screen or overlay the contract forbids reaches a ringing alarm", () => {
  // Fixed in BW-G2-03: the root layout plans from resolveRootLayer, which
  // checks the alarm flow before access (navigation contract §3.4).
  for (const accessDestination of ["loading", "onboarding", "paywall", "tabs"]) {
    for (const currentRoute of ["alarm-ringing", "(tabs)", "onboarding", "paywall"]) {
      const decision = resolveRootLayer({ alarmFlow: "ringing", access: accessStateFor(accessDestination, false) });
      const plan = planRootGate({ decision, currentRoute });
      assert.equal(plan.redirect, null, `no redirect while ringing (${accessDestination}, ${currentRoute})`);
      assert.equal(plan.overlay, "none", `no overlay while ringing (${accessDestination}, ${currentRoute})`);
    }
  }
  for (const forbidden of ["paywall", "onboarding", "auth", "access-loading"]) {
    assert.ok(RINGING_SCREEN_OUTRANKS.includes(forbidden), `${forbidden} is outranked by the ringing screen`);
  }
});

test("stop depends on none of the conditions that have trapped alarms", () => {
  assert.deepEqual([...STOP_MUST_NOT_DEPEND_ON].sort(), [
    "alarm-record",
    "auth-session",
    "device-unlock",
    "entitlement",
    "js-runtime",
    "microphone-permission",
    "network",
    "offline-cache",
    "onboarding-complete",
  ]);
});

for (const profile of ["android", "ios-26", "ios-18"]) {
  const t = (name, fn) => test(`[${profile}] ${name}`, fn);

  // ── schedule / list ───────────────────────────────────────────────────────

  t("schedule plans the next occurrence of each weekday in device-local time", async () => {
    const { module } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    const result = await module.schedule(spec());
    assert.equal(result.status, "scheduled");
    assert.equal(result.occurrences.length, 5);
    const list = await module.list();
    assert.equal(list[0].scheduledForUtc, "2026-12-08T11:30:00Z"); // Tue 06:30 EST
    assert.deepEqual(list[0].scheduledLocal, { date: "2026-12-08", time: "06:30", timeZone: "America/New_York" });
    for (const occ of list) {
      assert.match(occ.scheduledForUtc, SCHEDULED_FOR_UTC_PATTERN);
      assert.equal(occ.kind, "scheduled");
      assert.equal(occ.occurrenceId, occurrenceIdFor(occ.alarmId, occ.scheduledForUtc));
      assert.equal(occ.state, "pending");
    }
  });

  t("schedule is an upsert: rescheduling never duplicates occurrences", async () => {
    const { module } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    await module.schedule(spec());
    await module.schedule(spec({ schedule: { kind: "weekly", weekdays: [6], localTime: "08:00" } }));
    const list = await module.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].scheduledLocal.time, "08:00");
  });

  t("expected failures are results, not exceptions", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    assert.deepEqual(await module.schedule(spec({ enabled: false })), { status: "disabled" });
    assert.deepEqual(
      await module.schedule(spec({ schedule: { kind: "once", localDate: "2026-12-01", localTime: "06:30" } })),
      { status: "rejected", reason: "invalid-spec" },
    );
    fake.setPermission("scheduleAlarms", "denied");
    assert.deepEqual(await module.schedule(spec()), { status: "rejected", reason: "permission-denied" });
  });

  t("the microphone never decides whether an alarm can ring", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    const before = (await module.getPermissionStatus()).canRing;
    fake.setPermission("microphone", "denied");
    assert.equal((await module.getPermissionStatus()).canRing, before);
  });

  // ── ringing and the offline cache ─────────────────────────────────────────

  t("the ringing state comes from native state and carries the cached verse", async () => {
    const { ringing, fake } = await ringingFixture({ profile });
    assert.equal(ringing.occurrenceId, occurrenceIdFor(spec().alarmId, "2026-12-08T11:30:00Z"));
    assert.equal(ringing.cached.spec.passage.editionId, "engwebp");
    assert.equal(ringing.cached.spec.passage.text, spec().passage.text);
    assert.equal(countEvents(fake, "ringing"), 1);
  });

  // ── stop: the first known failure and the safety rule ─────────────────────

  t("offline cold start: stop silences with no JS alarm list, cache or definition", async () => {
    const { module, fake, ringing } = await ringingFixture({ profile });
    // The JS side has nothing (alarms = [] after a failed fetch); native lost
    // its cache entry and its definition too. Stop must still silence.
    fake.deleteCacheEntry(spec().alarmId);
    fake.forgetDefinition(spec().alarmId);
    const current = await module.getRinging();
    assert.equal(current.cached, null);
    assert.equal(current.alarmId, null);
    const result = await module.stop({ reason: "slide" });
    assert.deepEqual(result, { wasRinging: true, occurrenceId: ringing.occurrenceId });
    assert.equal(await module.getRinging(), null);
  });

  t("stop works with the microphone, notifications and alarm permission revoked", async () => {
    const { module, fake } = await ringingFixture({ profile });
    fake.setPermission("microphone", "denied");
    fake.setPermission("notifications", "denied");
    fake.setPermission("scheduleAlarms", "denied");
    assert.equal((await module.stop({ reason: "slide" })).wasRinging, true);
    assert.equal(await module.getRinging(), null);
  });

  t("stop needs no occurrence id, ignores a stale one, and is idempotent", async () => {
    const { module, fake, ringing } = await ringingFixture({ profile });
    const stale = await module.stop({ occurrenceId: "00000000-0000-5000-8000-000000000000", reason: "slide" });
    assert.deepEqual(stale, { wasRinging: true, occurrenceId: ringing.occurrenceId });
    assert.deepEqual(await module.stop({ reason: "slide" }), { wasRinging: false, occurrenceId: null });
    assert.equal(countEvents(fake, "stopped"), 1, "exactly one terminal outcome per occurrence");
    assert.equal(fake.occurrence(ringing.occurrenceId).state, "stopped");
  });

  t("stopping a weekly alarm plans its next occurrence", async () => {
    const { module, ringing } = await ringingFixture({ profile });
    await module.stop({ reason: "recital-complete" });
    const list = await module.list();
    assert.ok(!list.some((o) => o.occurrenceId === ringing.occurrenceId));
    assert.ok(list.some((o) => o.scheduledForUtc === "2026-12-15T11:30:00Z"), "next Tuesday is planned");
  });

  t("cancelling a ringing alarm silences it; sign-out silences and clears everything", async () => {
    const first = await ringingFixture({ profile });
    await first.module.cancel(spec().alarmId);
    assert.equal(await first.module.getRinging(), null);
    assert.deepEqual(await first.module.list(), []);

    const second = await ringingFixture({ profile });
    await second.module.cancelAll("signed-out");
    assert.equal(await second.module.getRinging(), null);
    assert.deepEqual(await second.module.list(), []);
    assert.equal(second.fake.events.at(-1).reason, "signed-out");
  });

  t("ringing always ends: it times out if nobody stops it", async () => {
    const { module, fake } = await ringingFixture({ profile });
    const limit = profile === "ios-18" ? 30 : MAX_RING_SECONDS;
    fake.advanceBy(limit * 1000 - 1);
    assert.ok(await module.getRinging());
    fake.advanceBy(1);
    assert.equal(await module.getRinging(), null);
    assert.equal(fake.events.at(-1).reason, "timeout");
  });

  // ── snooze ────────────────────────────────────────────────────────────────

  if (profile === "ios-18") {
    t("snooze is reported as unsupported and the alarm can still be stopped", async () => {
      const { module } = await ringingFixture({ profile });
      assert.deepEqual(await module.snooze({}), { snoozed: false, reason: "unsupported" });
      assert.equal((await module.stop({ reason: "slide" })).wasRinging, true);
    });
  } else {
    t("snooze keeps the occurrence id, re-rings later and respects the limit", async () => {
      const { module, fake, ringing } = await ringingFixture({ profile }, {
        snooze: { allowed: true, minutes: 9, maxCount: 1 },
      });
      const snoozed = await module.snooze({});
      assert.equal(snoozed.snoozed, true);
      assert.equal(snoozed.occurrenceId, ringing.occurrenceId);
      assert.equal(await module.getRinging(), null);
      fake.advanceBy(9 * MIN);
      const again = await module.getRinging();
      assert.equal(again.occurrenceId, ringing.occurrenceId);
      assert.equal(again.snoozeCount, 1);
      assert.deepEqual(await module.snooze({}), { snoozed: false, reason: "limit-reached" });
      assert.ok(await module.getRinging(), "a refused snooze leaves it ringing");
      assert.equal((await module.stop({ reason: "slide" })).wasRinging, true);
    });

    t("snooze can be turned off per alarm", async () => {
      const { module } = await ringingFixture({ profile }, {
        snooze: { allowed: false, minutes: 9, maxCount: 3 },
      });
      assert.deepEqual(await module.snooze({}), { snoozed: false, reason: "not-allowed" });
    });
  }

  // ── reboot, clock and time zone ───────────────────────────────────────────

  t("reboot keeps pending occurrences and their ids", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    const before = (await module.list()).map((o) => o.occurrenceId);
    const summary = fake.reboot(MONDAY_NOON_UTC + 60 * MIN, MONDAY_NOON_UTC + 70 * MIN);
    assert.equal(summary.missed, 0);
    assert.deepEqual((await module.list()).map((o) => o.occurrenceId), before);
  });

  t("an alarm due while the phone was off rings late within the grace window", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    const due = Date.UTC(2026, 11, 8, 11, 30);
    const summary = fake.reboot(due - MIN, due + (MISSED_RING_GRACE_MINUTES - 1) * MIN);
    assert.equal(summary.rungLate, 1);
    assert.ok(await module.getRinging());
  });

  t("an alarm due longer ago than the grace window is missed, and the next is planned", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    const due = Date.UTC(2026, 11, 8, 11, 30);
    const summary = fake.reboot(due - MIN, due + (MISSED_RING_GRACE_MINUTES + 1) * MIN);
    assert.equal(summary.missed, 1);
    assert.equal(await module.getRinging(), null);
    assert.ok((await module.list()).some((o) => o.scheduledForUtc === "2026-12-15T11:30:00Z"));
  });

  t("DST: a time in the spring-forward gap moves forward by the gap", async () => {
    const { module } = createFakeNativeAlarm({ now: Date.UTC(2027, 2, 10, 12), profile });
    await module.schedule(spec({ schedule: { kind: "once", localDate: "2027-03-14", localTime: "02:30" } }));
    const [occ] = await module.list();
    assert.equal(occ.scheduledForUtc, "2027-03-14T07:30:00Z"); // 03:30 EDT
    assert.equal(occ.scheduledLocal.time, "03:30");
  });

  t("DST: a time that happens twice rings once, at the earlier instant", async () => {
    const { module } = createFakeNativeAlarm({ now: Date.UTC(2027, 10, 3, 12), profile });
    await module.schedule(spec({ schedule: { kind: "once", localDate: "2027-11-07", localTime: "01:30" } }));
    const [occ] = await module.list();
    assert.equal(occ.scheduledForUtc, "2027-11-07T05:30:00Z"); // 01:30 EDT, not EST
  });

  t("DST: a weekly alarm keeps its wall-clock time across the change", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: Date.UTC(2027, 2, 12, 12), profile });
    await module.schedule(spec({ schedule: { kind: "weekly", weekdays: [1], localTime: "06:30" } }));
    assert.equal((await module.list())[0].scheduledForUtc, "2027-03-15T10:30:00Z"); // EDT
    fake.advanceTo(Date.UTC(2027, 2, 15, 10, 30));
    await module.stop({ reason: "slide" });
    assert.equal((await module.list())[0].scheduledLocal.time, "06:30");
  });

  t("time-zone change: pending alarms follow the new zone's wall clock", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    const oldIds = (await module.list()).map((o) => o.occurrenceId);
    fake.changeTimeZone("Europe/London");
    const list = await module.list();
    assert.equal(list.length, 5);
    for (const occ of list) {
      assert.equal(occ.scheduledLocal.time, "06:30");
      assert.equal(occ.scheduledLocal.timeZone, "Europe/London");
      assert.ok(!oldIds.includes(occ.occurrenceId), "a new instant gets a new id");
    }
    assert.equal(countEvents(fake, "missed") + countEvents(fake, "stopped"), 0, "dropped ids were never outcomes");
  });

  t("manual clock change past an alarm by more than the grace window marks it missed", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    const summary = fake.setClock(Date.UTC(2026, 11, 8, 14, 0));
    assert.equal(summary.missed, 1);
    assert.equal(await module.getRinging(), null);
  });

  // ── other invariants ──────────────────────────────────────────────────────

  t("two alarms at the same minute ring one after the other", async () => {
    const { module, fake } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    await module.schedule(spec({ alarmId: "0b5d7e3c-2a41-4f9e-8c66-5d3f1a2b9e01" }));
    fake.advanceTo(Date.UTC(2026, 11, 8, 11, 30));
    const first = await module.getRinging();
    await module.stop({ reason: "slide" });
    fake.advanceBy(1000); // the waiting alarm rings right away
    const second = await module.getRinging();
    assert.ok(second);
    assert.notEqual(second.occurrenceId, first.occurrenceId);
  });

  t("a test ring uses a UUIDv4 test occurrence, stops the same way and leaves the schedule alone", async () => {
    const { module } = createFakeNativeAlarm({ now: MONDAY_NOON_UTC, profile });
    await module.schedule(spec());
    const before = (await module.list()).map((o) => o.occurrenceId);
    const ringing = await module.ringTest(spec());
    assert.equal(ringing.kind, "test");
    assert.match(ringing.occurrenceId, UUID_V4_PATTERN);
    assert.equal(ringing.cached.spec.passage.text, spec().passage.text);
    assert.equal((await module.stop({ reason: "slide" })).wasRinging, true);
    assert.equal(await module.getRinging(), null);
    assert.deepEqual((await module.list()).map((o) => o.occurrenceId), before);
  });

  t("a test ring never interrupts a real alarm", async () => {
    const { module, ringing } = await ringingFixture({ profile });
    const result = await module.ringTest(spec());
    assert.equal(result.occurrenceId, ringing.occurrenceId);
    assert.equal(result.kind, "scheduled");
  });
}
