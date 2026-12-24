// Alarms home (V3, frames A01 to A04): the state rules. The next wake-up is confirmed only by
// the native schedule; the permission warning comes first; scheduling failed, iOS below 26,
// fetch failed and loading are states of their own.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  alarmConfirmation,
  alarmMinutes,
  alarmsHomeView,
  dayRelation,
  nativeAlarmId,
  needsNewId,
  nextLocalRingMs,
  occurrenceClock,
  repeatSummary,
  retryMissingSchedules,
  untilParts,
} from "./alarmsHome.ts";

const NOW = new Date(2026, 11, 10, 22, 30).getTime(); // Thu 10 Dec 2026, 22:30 local
const at = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();
const morning = { id: "1796802362095f0LIYJPIW", hour: 6, minute: 30, isPM: false, days: [false, true, true, true, true, true, false], name: "Morning wake", verseRef: "Romans 8:1", enabled: true, alarmType: "verse", verseMode: "memory", wakeUpCheckTypes: ["typing"] };
const weekend = { id: "w-1", hour: 7, minute: 45, isPM: false, days: [true, false, false, false, false, false, true], name: "Weekend wake", verseRef: "Psalm 23:1", enabled: true, alarmType: "verse", verseMode: "declare", wakeUpCheckTypes: ["math"] };
const backup = { id: "b-1", hour: 8, minute: 30, isPM: false, days: [true, true, true, true, true, true, true], name: "Backup alarm", verseRef: "", enabled: false, alarmType: "normal" };
const occ = (alarm, iso, over = {}) => ({
  occurrenceId: `${alarm.id}-${iso}`,
  alarmId: nativeAlarmId(alarm),
  scheduledForUtc: iso,
  scheduledLocal: { date: "x", time: "x", timeZone: "x" },
  state: "pending",
  snoozeCount: 0,
  reringAtUtc: null,
  kind: "scheduled",
  ...over,
});
const base = (over = {}) => ({
  platform: "android",
  engine: "available",
  loaded: true,
  fetchError: false,
  alarms: [morning, weekend, backup],
  scheduled: [occ(morning, at(11, 6, 30)), occ(weekend, at(12, 7, 45))],
  permissionIssue: false,
  configureError: false,
  now: NOW,
  ...over,
});

test("next wake-up: the native schedule's earliest occurrence of an enabled alarm; the rest below by time", () => {
  const v = alarmsHomeView(base());
  assert.equal(v.kind, "list");
  assert.equal(v.hero.kind, "next");
  assert.equal(v.hero.alarm.id, morning.id);
  assert.equal(v.hero.atMs, Date.parse(at(11, 6, 30)));
  assert.equal(v.hero.confirmed, true);
  assert.deepEqual(v.rows.map((r) => [r.alarm.id, r.status]), [["w-1", "confirmed"], ["b-1", "off"]]);
  assert.equal(v.staleBanner, false);
});

test("a snoozed occurrence counts at its re-ring time; tests, past and finished occurrences don't count", () => {
  const scheduled = [
    occ(morning, at(11, 6, 30), { kind: "test" }),
    occ(morning, at(10, 6, 30)), // past
    occ(weekend, at(10, 23, 0), { state: "stopped" }),
    occ(weekend, at(10, 22, 0), { state: "snoozed", reringAtUtc: at(10, 23, 5) }),
  ];
  const v = alarmsHomeView(base({ scheduled }));
  assert.equal(v.hero.kind, "schedulingIssue", "morning is on but has no live occurrence");
  assert.equal(v.hero.alarm.id, morning.id);
  const ok = alarmsHomeView(base({ alarms: [weekend], scheduled }));
  assert.equal(ok.hero.kind, "next");
  assert.equal(ok.hero.atMs, Date.parse(at(10, 23, 5)));
  assert.deepEqual(occurrenceClock(ok.hero.atMs), { hour: 11, minute: 5, isPM: true });
});

test("never claims an alarm will ring unless native confirms it: on but unscheduled is a scheduling issue", () => {
  const v = alarmsHomeView(base({ scheduled: [occ(weekend, at(12, 7, 45))] }));
  assert.equal(v.hero.kind, "schedulingIssue");
  assert.equal(v.hero.alarm.id, morning.id);
  assert.ok(v.rows.some((r) => r.alarm.id === morning.id && r.status === "notConfirmed"), "keep edit and disable available below the warning");
  assert.equal(alarmConfirmation(morning, [], NOW), "notConfirmed");
  assert.equal(alarmConfirmation(backup, [], NOW), "off");
  assert.equal(alarmConfirmation(morning, null, NOW), "unknown");
  // AlarmKit couldn't configure: an issue even when the list looks fine.
  assert.equal(alarmsHomeView(base({ configureError: true })).hero.kind, "schedulingIssue");
});

test("the native id is the saved id lowercased (legacyAlarmToSpec)", () => {
  assert.equal(nativeAlarmId(morning), "1796802362095f0liyjpiw");
  assert.equal(alarmConfirmation(morning, [occ(morning, at(11, 6, 30))], NOW), "confirmed");
  const src = fs.readFileSync(new URL("../../features/alarm/legacyAlarm.ts", import.meta.url), "utf8");
  assert.match(src, /alarmId: alarm\.id\.toLowerCase\(\)/);
});

test("the permission warning comes first, above the details, and lists every alarm as saved", () => {
  const v = alarmsHomeView(base({ permissionIssue: true }));
  assert.equal(v.hero.kind, "permission");
  assert.equal(v.hero.alarm.id, morning.id, "names the next alarm");
  assert.equal(v.rows.length, 3, "Saved alarms: every alarm");
  assert.deepEqual(v.rows.map((row) => row.status), ["notConfirmed", "notConfirmed", "off"]);
  // With every alarm off there's nothing at risk: all off instead.
  const off = alarmsHomeView(base({ permissionIssue: true, alarms: [backup] }));
  assert.equal(off.hero.kind, "allOff");
});

test("all off, empty, loading, fetch failed, stale list and iOS below 26", () => {
  const allOff = alarmsHomeView(base({ alarms: [{ ...morning, enabled: false }, backup], scheduled: [] }));
  assert.equal(allOff.hero.kind, "allOff");
  assert.equal(allOff.rows.length, 2);
  assert.deepEqual(alarmsHomeView(base({ alarms: [] })), { kind: "empty" });
  assert.deepEqual(alarmsHomeView(base({ loaded: false })), { kind: "loading" });
  assert.deepEqual(alarmsHomeView(base({ alarms: [], fetchError: true })), { kind: "fetchError" });
  assert.equal(alarmsHomeView(base({ fetchError: true })).staleBanner, true);
  assert.deepEqual(alarmsHomeView(base({ platform: "ios", engine: "unavailable" })), { kind: "unsupported" });
  assert.deepEqual(alarmsHomeView(base({ engine: "pending" })), { kind: "loading" });
  // Only iOS: an Android build without the engine (Expo Go) still lists alarms, unconfirmed.
  const android = alarmsHomeView(base({ platform: "android", engine: "unavailable", scheduled: null }));
  assert.equal(android.kind, "list");
});

test("a schedule that can't be read promises nothing: needs attention, never a next wake-up", () => {
  for (const platform of ["web", "ios", "android"]) {
    const v = alarmsHomeView(base({ platform, scheduled: null }));
    assert.equal(v.hero.kind, "unverified", platform);
    assert.equal(v.hero.alarm.id, morning.id, "names the alarm meant to ring soonest");
    assert.equal(v.rows.length, 3, "every alarm stays reachable below");
    assert.deepEqual(v.rows.map((r) => r.status), ["unknown", "unknown", "off"]);
  }
  assert.equal(alarmsHomeView(base({ alarms: [backup], scheduled: null })).hero.kind, "allOff");
});

test("an iPhone alarm the schedule doesn't have needs attention, whatever its id", () => {
  const ios = { platform: "ios", scheduled: [] };
  const saved = { ...morning, id: "00000000-0000-0000-0000-000000000001" };
  for (const alarm of [morning, saved]) assert.equal(alarmsHomeView(base({ ...ios, alarms: [alarm] })).hero.kind, "schedulingIssue");
  // AlarmKit refuses ids that aren't UUIDs, so retrying the same id can't work: it is saved again.
  assert.equal(needsNewId("ios", morning), true);
  assert.equal(needsNewId("ios", saved), false);
  assert.equal(needsNewId("android", morning), false);
  const patch = fs.readFileSync(new URL("../../../../patches/expo-alarm-kit@0.1.11.patch", import.meta.url), "utf8");
  assert.match(patch, /UUID\(uuidString: id\)/);
  const route = fs.readFileSync(new URL("../../app/(tabs)/alarms/index.tsx", import.meta.url), "utf8");
  // The replacement is saved and scheduled before the old record goes.
  assert.match(route, /const saved = await addAlarm\([^;]+;\s*if \(!saved\.success\) return saved;\s*deleteAlarm\(/);
});

test("retry a failed iOS guest schedule without replacing a confirmed snooze or disabled alarm", async () => {
  const snoozed = occ(weekend, at(10, 22, 0), { state: "snoozed", reringAtUtc: at(10, 23, 5) });
  const v = alarmsHomeView(base({ platform: "ios", configureError: true, scheduled: [snoozed] }));
  assert.equal(v.hero.kind, "schedulingIssue");
  const attempted = [];
  const schedule = async (id) => { attempted.push(id); return true; };
  assert.equal(await retryMissingSchedules(v.rows, false, schedule), true);
  assert.deepEqual(attempted, [morning.id], "only the missing alarm: never the snoozed or the disabled one");
  const unreadable = alarmsHomeView(base({ platform: "ios", configureError: true, scheduled: null }));
  assert.equal(await retryMissingSchedules(unreadable.rows, false, schedule), false, "an unreadable schedule alone is no reason to reschedule");
  assert.deepEqual(attempted, [morning.id]);
  assert.equal(await retryMissingSchedules(unreadable.rows, true, async () => false), false);
  assert.equal(await retryMissingSchedules(unreadable.rows, true, async () => { throw Error("failed"); }), false);
  assert.equal(await retryMissingSchedules([], true, schedule), false);
});

test("local next ring: repeat days, one-time, 12 AM and 12 PM", () => {
  assert.equal(nextLocalRingMs({ ...weekend, scheduleType: "one-time" }, NOW), new Date(2026, 11, 11, 7, 45).getTime());
  assert.equal(alarmMinutes({ hour: 12, minute: 5, isPM: false }), 5);
  assert.equal(alarmMinutes({ hour: 12, minute: 5, isPM: true }), 12 * 60 + 5);
  assert.equal(alarmMinutes({ hour: 6, minute: 30, isPM: true }), 18 * 60 + 30);
  // Thursday 22:30: weekend alarm → Saturday 07:45.
  assert.equal(nextLocalRingMs(weekend, NOW), new Date(2026, 11, 12, 7, 45).getTime());
  // One-time (no days) → the next 06:30, tomorrow.
  assert.equal(nextLocalRingMs({ ...morning, days: [false, false, false, false, false, false, false] }, NOW), new Date(2026, 11, 11, 6, 30).getTime());
  assert.equal(nextLocalRingMs(backup, NOW), null, "off");
});

test("repeat summaries, countdown and day relation", () => {
  assert.deepEqual(repeatSummary(morning.days), { kind: "weekdays" });
  assert.deepEqual(repeatSummary(weekend.days), { kind: "weekends" });
  assert.deepEqual(repeatSummary(backup.days), { kind: "everyDay" });
  assert.deepEqual(repeatSummary([false, false, false, false, false, false, false]), { kind: "once" });
  assert.deepEqual(repeatSummary([false, true, false, true, false, false, false]), { kind: "days", days: [1, 3] });
  assert.deepEqual(untilParts(NOW + (7 * 60 + 5) * 60_000, NOW), { hours: 7, minutes: 5 });
  assert.deepEqual(untilParts(NOW - 1000, NOW), { hours: 0, minutes: 0 });
  assert.equal(dayRelation(NOW + 60_000, NOW), "today");
  assert.equal(dayRelation(new Date(2026, 11, 11, 6, 30).getTime(), NOW), "tomorrow");
  assert.equal(dayRelation(new Date(2026, 11, 13, 6, 30).getTime(), NOW), "later");
});

test("the screen reads real data only, and its copy never makes the recital the way to stop", () => {
  const route = fs.readFileSync(new URL("../../app/(tabs)/alarms/index.tsx", import.meta.url), "utf8");
  assert.match(route, /nativeAlarm\.list\(\)/);
  assert.match(route, /alarmsHomeView\(\{/);
  assert.match(route, /alarmBridgeKind\(\)/);
  assert.doesNotMatch(route, /from "@\/features\/companion\/(Rive|CompanionView)/);
  const en = JSON.parse(fs.readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));
  const copy = JSON.stringify(en.alarmsHome);
  assert.doesNotMatch(copy, /dismiss|required|KJV|Olive/i, "audit S4 and D-008: no 'recite to dismiss'");
});
