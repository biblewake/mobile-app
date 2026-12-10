// The ringing screen (app/alarm/ringing.tsx, BW-G3-02): its pure decisions, every link form
// reaching it, and the safety rules read from its source (native alarm contract §4, D-003,
// D-024, DESIGN_DIRECTION §4.6). Never rendered in a preview: it is the alarm screen.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  cleanRingParams,
  isTestRing,
  primaryAction,
  recitalVerse,
  ringAlarmId,
  ringingRouteParams,
  ringParamsForRecital,
  secondRingOffered,
  snoozeOffered,
  STOP_HOLD_MS,
} from "./ringingScreen.ts";
import { occurrenceFromRing } from "../alarmRecital.ts";
import { RINGING_PATH, planIncomingLink } from "../incomingLink.ts";
import { ALARM_OCCURRENCE_TEST_VECTORS } from "../contracts/ids.ts";
import { occurrenceIdFor } from "../../features/alarm/occurrenceId.ts";

const V = ALARM_OCCURRENCE_TEST_VECTORS[0];
const screen = fs.readFileSync(new URL("../../app/alarm/ringing.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");

function ringing(overrides = {}) {
  return {
    occurrenceId: V.occurrenceId,
    alarmId: V.alarmId,
    startedAtUtc: "2026-12-08T06:30:02.000Z",
    snoozeCount: 1,
    source: "ios-alarmkit",
    cached: {
      schemaVersion: 1,
      writtenAtUtc: "2026-12-07T12:00:00.000Z",
      spec: { alarmId: V.alarmId, snooze: { allowed: true, minutes: 9, maxCount: 3 }, passage: null },
    },
    kind: "scheduled",
    ...overrides,
  };
}

test("route params: only strings, from every link form", () => {
  assert.deepEqual(cleanRingParams({ alarmId: "a", occurrenceId: ["x", "y"], kind: "test", junk: "z", type: "" }), { alarmId: "a", kind: "test" });
  assert.equal(RINGING_PATH, "/alarm/ringing");
  assert.ok(fs.existsSync(new URL("../../app/alarm/ringing.tsx", import.meta.url)));
  assert.equal(fs.existsSync(new URL("../../app/alarm-ringing.tsx", import.meta.url)), false, "the legacy screen is retired");
  const forms = [
    `biblewake://alarm-ringing?alarmId=${V.alarmId}&type=verse&nativeOccurrence=true`,
    `/alarm-ringing?alarmId=${V.alarmId}&isTest=true`,
    `biblewake://alarm/ringing?alarmId=${V.alarmId}&occurrenceId=${V.occurrenceId}&scheduledForUtc=${V.scheduledForUtc}&kind=scheduled`,
    `biblewake://alarm/ringing?alarmId=${V.alarmId}&occurrenceId=${V.occurrenceId}&kind=test`,
  ];
  for (const url of forms) {
    const plan = planIncomingLink(url, { layer: "gate", gate: "paywall" });
    assert.equal(plan.kind, "alarm", url);
    assert.ok(plan.href.startsWith(`${RINGING_PATH}?`), plan.href);
    const params = cleanRingParams(Object.fromEntries(new URLSearchParams(plan.href.split("?")[1])));
    assert.equal(params.alarmId, V.alarmId, url);
  }
});

test("native state wins over the link: test or scheduled, and which alarm", () => {
  assert.equal(isTestRing({ isTest: "true" }, ringing()), false);
  assert.equal(isTestRing({}, ringing({ kind: "test" })), true);
  assert.equal(isTestRing({ kind: "test" }, null), true);
  assert.equal(isTestRing({ isTest: "true" }, null), true);
  assert.equal(ringAlarmId({ alarmId: "link" }, ringing()), V.alarmId);
  assert.equal(ringAlarmId({ alarmId: "link" }, ringing({ alarmId: null })), "link");
  assert.equal(ringAlarmId({}, null), null);
});

test("the recital settles the native occurrence with its snooze count", () => {
  // iOS: no link; the planned time comes from the native list.
  const listed = [{ occurrenceId: V.occurrenceId, scheduledForUtc: V.scheduledForUtc }];
  const occurrence = occurrenceFromRing(ringParamsForRecital({}, ringing({ snoozeCount: 2 }), listed), occurrenceIdFor);
  assert.deepEqual(occurrence, { occurrenceId: V.occurrenceId, alarmId: V.alarmId, scheduledForUtc: V.scheduledForUtc, kind: "scheduled", snoozeCount: 2 });
  // Android contract link, nothing native any more (already stopped): the link's values.
  const fromLink = occurrenceFromRing(
    ringParamsForRecital({ alarmId: V.alarmId, occurrenceId: V.occurrenceId, scheduledForUtc: V.scheduledForUtc, snoozeCount: "3" }, null),
    occurrenceIdFor,
  );
  assert.equal(fromLink.snoozeCount, 3);
  // A test ring is never a scheduled occurrence (never rewarded).
  const testId = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
  const testRing = occurrenceFromRing(ringParamsForRecital({}, ringing({ kind: "test", occurrenceId: testId, snoozeCount: 0 })), occurrenceIdFor);
  assert.equal(testRing.kind, "test");
  // A legacy link with only an alarm id is not settled.
  assert.equal(occurrenceFromRing(ringParamsForRecital({ alarmId: V.alarmId }, null), occurrenceIdFor), null);
});

test("Snooze shows only when the engine snoozes and the alarm's policy has one left", () => {
  assert.equal(snoozeOffered(ringing(), true), true);
  assert.equal(snoozeOffered(ringing(), false), false);
  assert.equal(snoozeOffered(null, true), false);
  assert.equal(snoozeOffered(ringing({ snoozeCount: 3 }), true), false);
  assert.equal(snoozeOffered(ringing({ cached: null }), true), false);
  const off = ringing();
  off.cached.spec.snooze.allowed = false;
  assert.equal(snoozeOffered(off, true), false);
});

test("with no alarm record (offline cold start) the screen offers Stop only", () => {
  assert.equal(primaryAction(true), "recital");
  assert.equal(primaryAction(false), "none");
});

test("a ring with no link brings the screen up with the native occurrence", () => {
  assert.deepEqual(ringingRouteParams(ringing()), { occurrenceId: V.occurrenceId, snoozeCount: "1", alarmId: V.alarmId, nativeOccurrence: "true" });
  assert.deepEqual(ringingRouteParams(ringing({ kind: "test", alarmId: null, snoozeCount: 0 })), { occurrenceId: V.occurrenceId, snoozeCount: "0", isTest: "true" });
  const session = fs.readFileSync(new URL("../../features/alarm/useNativeRingingSession.ts", import.meta.url), "utf8");
  assert.match(session, /if \(getAlarmSession\(\)\.flow !== "none"\) return;/, "never replaces a session in progress");
  assert.doesNotMatch(session, /endAlarmSession/, "never ends a session");
  const layout = fs.readFileSync(new URL("../../app/_layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /useNativeRingingSession\(\);/);
  assert.match(layout, /name="alarm\/ringing"/);
  assert.doesNotMatch(layout, /name="alarm-ringing"/);
});

test("safety rules, read from the screen's source", () => {
  // Stop is always on the ring: hold-to-stop (~1 s) with a fill ring, a one-step screen-reader action.
  assert.equal(STOP_HOLD_MS, 1000);
  assert.match(screen, /testID="alarm-ringing-stop"/);
  assert.match(screen, /accessibilityActions=\{\[\{ name: "activate" \}\]\}/);
  assert.match(screen, /onAccessibilityAction=\{\(\) => void stopAndLeave\(\)\}/);
  // Stop is rendered unless the "good morning" caption has replaced it after stopping;
  // it does not wait for native state, the alarm record or anything else.
  const ring = screen.slice(screen.indexOf("// ── The ring"));
  const stopAt = ring.indexOf('testID="alarm-ringing-stop"');
  const guard = ring.lastIndexOf("{goodMorning ? (", stopAt);
  assert.ok(guard !== -1 && guard < stopAt, "Stop sits only behind the good-morning caption");
  assert.doesNotMatch(ring.slice(guard, stopAt), /ringing ===|ringing &&|alarm &&|ring &&/);
  // Stopping uses the native module, silences first, and never waits on the recital or network.
  assert.match(screen, /await nativeAlarm\.stop\(\{ occurrenceId: ring\?\.occurrenceId, reason \}\);/);
  assert.match(screen, /if \(plan\.stopRingingNow\) await stopAlarm\(\);\n\s+if \(Platform\.OS === "android" && !\(await requestAndroidDeviceUnlock\(\)\)\) return;/);
  // D-024 and D-003: checks keep ringing (no stop before them); the verse recital stops the sound.
  assert.match(screen, /if \(phase === "recital" && alarmType === "verse"\) void stopAlarm\(\);/);
  // No Rive, no flight engine, no access, billing, paywall or gate on this screen.
  assert.doesNotMatch(screen, /RiveCompanion|@rive-app|CompanionView|useFlight|features\/companion\/(?!assets)/);
  assert.match(screen, /COMPANION_STILLS\.sleeping/);
  assert.doesNotMatch(screen, /from "[^"]*(paywall|GateView|revenuecat|accessGate|rootGate)[^"]*"/i);
  assert.doesNotMatch(screen, /useSubscription|router\.(push|replace)\("\/(paywall|onboarding|auth)/);
  // The JS player only previews a test ring nothing native is ringing; the native alarm owns the sound.
  assert.match(screen, /const previewSound = isTest && ringing === null && !fromAlarmKit;/);
  // 64 pt targets, alarm colour roles only.
  assert.match(screen, /minHeight: 64/);
  assert.doesNotMatch(screen.slice(screen.indexOf("const styles")), /"#[0-9A-Fa-f]{3,6}"/, "colours come from alarmColors");
});

// ── QA-11: the alarm-path edges ──────────────────────────────────────────────

test("QA-11d: the recital uses the alarm record, else the offline cache's seeded passage, else Stop only", () => {
  const record = { id: "a1", verseRef: "Psalm 23:1", verseText: "The Lord is my shepherd" };
  assert.deepEqual(recitalVerse(record, ringing(), "John 3:16"), { alarmId: "a1", reference: "Psalm 23:1", text: "The Lord is my shepherd", source: "record" });
  const cached = ringing();
  cached.cached.spec.passage = { text: "For God so loved the world…", reference: { book: "JHN", chapter: 3, verse: 16 } };
  assert.deepEqual(recitalVerse(null, cached, "John 3:16"), { alarmId: V.alarmId, reference: "John 3:16", text: "For God so loved the world…", source: "cache" });
  assert.equal(recitalVerse(null, ringing(), null), null, "no passage cached");
  assert.equal(recitalVerse(undefined, null, null), null);
  assert.match(screen, /planSlideToStop\(\{ alarmLoaded: !!verse, checksCount: checks\.length \}\)/);
  assert.match(screen, /const action = primaryAction\(!!verse\);/);
  assert.match(screen, /if \(phase === "recital" && verse\) \{/);
});

test("QA-11a: another ring during the checks or recital gets an in-app Stop; the screen's own ring does not", () => {
  const other = ringing({ occurrenceId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427" });
  assert.equal(secondRingOffered("checks", ringing(), V.occurrenceId), false, "D-024: its own ring keeps ringing through the checks");
  assert.equal(secondRingOffered("checks", other, V.occurrenceId), true);
  assert.equal(secondRingOffered("recital", other, V.occurrenceId), true);
  assert.equal(secondRingOffered("recital", null, V.occurrenceId), false);
  assert.equal(secondRingOffered("ringing", other, V.occurrenceId), false, "the ring screen has its own Stop");
  assert.equal((screen.match(/return withSecondRingStop\(/g) ?? []).length, 2, "checks and recital");
  assert.match(screen, /onPress=\{\(\) => void nativeAlarm\.stop\(\{ occurrenceId: ring\?\.occurrenceId, reason: "slide" \}\)\}/);
});

test("QA-11b: a crash on the ringing screen keeps a Stop instead of the app-wide Restart screen", () => {
  assert.match(screen, /<ErrorBoundary FallbackComponent=\{RingingCrashFallback\}>\s+<AlarmRingingScreen \/>/);
  const fallback = screen.slice(screen.indexOf("function RingingCrashFallback"), screen.indexOf("export default function AlarmRingingRoute"));
  assert.match(fallback, /await nativeAlarm\.stop\(\{ reason: "slide" \}\);/);
  assert.match(fallback, /testID="alarm-ringing-crash-stop"/);
  // The fallback uses nothing that the crashed screen might have broken: no record, verse, recital or Rive.
  assert.doesNotMatch(fallback, /useAlarms|RecitalFlow|COMPANION|getRinging/);
});

test("QA-11c: while an alarm is up, the app doesn't wait for fonts, and finds a native ring before the font wait", () => {
  const layout = fs.readFileSync(new URL("../../app/_layout.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const root = layout.slice(layout.indexOf("function RootLayout()"));
  const hook = root.indexOf("useNativeRingingSession();");
  const wait = root.indexOf("if (!fonts.settled && !alarmUp) return null;");
  assert.ok(hook !== -1 && wait !== -1 && hook < wait, "the native ring check runs before the font wait");
  assert.match(root, /const alarmUp = useAlarmSession\(\)\.flow !== "none";/);
  assert.match(root, /if \(fonts\.settled \|\| alarmUp\) \{\s+SplashScreen\.hideAsync\(\);/);
  assert.equal((layout.match(/useNativeRingingSession\(\);/g) ?? []).length, 1, "mounted once");
});
