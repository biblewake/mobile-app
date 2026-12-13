// D-027 (closes audit QA-01): wake-up checks that can't run fall back to math, then offer Stop
// after 3 failed tries or 2 minutes. The rules are pure (lib/wakeUpCheckFallback.ts); the wiring
// is read from source, because the check flow is part of the alarm screen and is never rendered
// in a preview.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  checkAttemptsFor,
  checkRunKey,
  clearCheckAttempts,
  monotonicNow,
  checkStopOffered,
  effectiveCheck,
  failedTooOften,
  msUntilTimedStop,
  recordFailure,
  resetCheckAttemptsForTests,
  saveCheckAttempts,
  STOP_AFTER_FAILURES,
  STOP_AFTER_MS,
  switchUnavailableCheck,
} from "./wakeUpCheckFallback.ts";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const T0 = Date.UTC(2026, 11, 10, 6, 30);
const fresh = (over = {}) => ({ startedAt: T0, failures: 0, switchedToMath: [], ...over });

test("D-027 thresholds: 3 failed tries, 2 minutes", () => {
  assert.equal(STOP_AFTER_FAILURES, 3);
  assert.equal(STOP_AFTER_MS, 120_000);
});

test("Stop shows after 3 failed tries, whatever the time", () => {
  let a = fresh();
  for (let i = 0; i < 2; i++) a = recordFailure(a);
  assert.equal(checkStopOffered(a, T0 + 1000), false, "2 tries");
  a = recordFailure(a);
  assert.equal(checkStopOffered(a, T0 + 1000), true, "3 tries");
  assert.equal(checkStopOffered(recordFailure(a), T0 + 1000), true, "stays");
  assert.equal(failedTooOften(a), true);
  assert.equal(failedTooOften(fresh({ failures: 2 })), false);
});

test("Stop shows after 2 minutes in the checks, with no failures", () => {
  const a = fresh();
  assert.equal(checkStopOffered(a, T0 + STOP_AFTER_MS - 1), false);
  assert.equal(checkStopOffered(a, T0 + STOP_AFTER_MS), true);
  assert.equal(checkStopOffered(a, T0 + 60 * STOP_AFTER_MS), true);
  assert.equal(msUntilTimedStop(a, T0), STOP_AFTER_MS);
  assert.equal(msUntilTimedStop(a, T0 + 30_000), 90_000);
  assert.equal(msUntilTimedStop(a, T0 + STOP_AFTER_MS + 5), 0);
});

test("a photo check that can't run switches to math; math and typing never switch", () => {
  const checks = ["typing", "devotional", "math"];
  let a = fresh();
  assert.equal(effectiveCheck(checks, 1, a), "devotional");
  a = switchUnavailableCheck(a, checks, 1);
  assert.equal(effectiveCheck(checks, 1, a), "math");
  assert.deepEqual(a.switchedToMath, [1]);
  assert.equal(switchUnavailableCheck(a, checks, 1), a, "a second report changes nothing");
  assert.equal(switchUnavailableCheck(a, checks, 0), a, "typing stays");
  assert.equal(switchUnavailableCheck(a, checks, 2), a, "math stays");
  assert.equal(effectiveCheck(checks, 0, a), "typing");
  // Switching isn't a failed try: the Stop comes from tries or time.
  assert.equal(a.failures, 0);
});

test("the attempt record outlives the check screen: back to ringing and in again keeps the clock, tries and switch", () => {
  resetCheckAttemptsForTests();
  const first = checkAttemptsFor("key-1", T0);
  assert.deepEqual(first, fresh());
  saveCheckAttempts("key-1", switchUnavailableCheck(recordFailure(first), ["devotional"], 0));
  const again = checkAttemptsFor("key-1", T0 + 90_000);
  assert.equal(again.startedAt, T0, "the 2 minutes count from the first start");
  assert.equal(again.failures, 1);
  assert.deepEqual(again.switchedToMath, [0]);
  assert.equal(checkAttemptsFor("key-2", T0 + 5).startedAt, T0 + 5, "another run starts fresh");
  resetCheckAttemptsForTests();
});

test("the check flow wires the fallback and the Stop", () => {
  const flow = read("../components/recital/WakeUpCheckFlow.tsx");
  // The record is per run (progress key), and every change is saved there.
  assert.match(flow, /useState<CheckAttempts>\(\(\) => checkAttemptsFor\(runKey\)\)/);
  assert.match(flow, /saveCheckAttempts\(runKey, next\);/);
  // The 2-minute timer, and the Stop decision.
  assert.match(flow, /setTimeout\(\(\) => setTimeUp\(true\), msUntilTimedStop\(\{ startedAt, failures: 0, switchedToMath: \[\] \}, monotonicNow\(\)\)\)/);
  assert.doesNotMatch(flow, /Date\.now\(\)\)\)/, "the timer uses the monotonic clock");
  assert.match(flow, /const stopShown = timeUp \|\| failedTooOften\(attempts\);/);
  // Failures: a wrong answer and a rejected photo. Unavailable: the photo switches to math.
  assert.match(flow, /<MathChallenge key=\{`\$\{index\}:math`\} difficulty=\{difficulty\} onSuccess=\{\(\) => void advance\(\)\} onFailure=\{onFailure\} \/>/);
  assert.match(flow, /onRejected=\{onFailure\}/);
  assert.match(flow, /onUnavailable=\{\(\) => update\(\(current\) => switchUnavailableCheck\(current, checks, index\)\)\}/);
  assert.match(flow, /const check = effectiveCheck\(checks, index, attempts\);/);
  // The Stop is a 64 pt button that calls straight through, shown on the check and while loading.
  const bar = flow.slice(flow.indexOf("const stopBar"), flow.indexOf("if (index === null || index >= checks.length) return ("));
  assert.match(bar, /onPress=\{onStop\}/);
  assert.match(bar, /minHeight: 64/);
  assert.equal((flow.match(/\{stopBar\}/g) ?? []).length, 2, "loading and check views");
  // Strings come from the locale file.
  assert.doesNotMatch(flow, /Couldn't save/);
  const en = JSON.parse(read("../locales/en/common.json"));
  for (const key of ["switchedToMath", "stopOffered", "stop", "saveError"]) assert.ok(en.alarm.checks[key], key);
});

test("the math check reports wrong answers; the ringing screen's Stop silences natively first", () => {
  const math = read("../components/recital/MathChallenge.tsx");
  assert.match(math, /setHasError\(true\);\n\s+setAnswer\(""\);\n\s+onFailure\?\.\(\);/);
  const screen = read("../app/alarm/ringing.tsx");
  assert.match(screen, /onStop=\{\(\) => void stopAndLeave\(\)\}/);
  // stopAndLeave: native stop first, never waiting on anything else; then the good-morning caption and Home.
  const stop = screen.slice(screen.indexOf("const stopAndLeave = async () => {"));
  assert.match(stop, /^const stopAndLeave = async \(\) => \{\n\s+if \(!await stopAlarm\(true\)\.then\(\(\) => stillCurrent\(\), \(\) => false\)\) return;\n(\s+\/\/.*\n)?\s+setPhase\("ringing"\);/);
  assert.match(screen, /await Promise\.all\(\[\s+nativeAlarm\.stop\(\{ occurrenceId: ring\?\.occurrenceId, reason \}\),/);
});

// ── Follow-ups after #97's review ─────────────────────────────────────────────

test("the 2-minute timer is clamped: a clock earlier than the start never pushes it past 2 minutes", () => {
  const a = fresh();
  assert.equal(msUntilTimedStop(a, T0 - 60 * 60 * 1000), STOP_AFTER_MS, "an hour back");
  assert.equal(msUntilTimedStop(a, T0 - 1), STOP_AFTER_MS);
  assert.equal(msUntilTimedStop(a, T0 + 1), STOP_AFTER_MS - 1);
  // The clock is monotonic where the runtime has one.
  const before = monotonicNow();
  assert.ok(monotonicNow() >= before);
  assert.equal(typeof monotonicNow(), "number");
  assert.match(read("./wakeUpCheckFallback.ts"), /export function checkAttemptsFor\(runKey: string, now: number = monotonicNow\(\)\)/);
});

test("each ringing screen has its own run: a later ring of the same alarm that day starts fresh, and leaving clears it", () => {
  resetCheckAttemptsForTests();
  const morning = checkRunKey("@bible_wake_checks:u:a:2026-11-10", 1000);
  const snoozed = checkRunKey("@bible_wake_checks:u:a:2026-11-10", 541_000);
  assert.notEqual(morning, snoozed);
  saveCheckAttempts(morning, fresh({ failures: 3 }));
  assert.equal(checkAttemptsFor(snoozed, T0).failures, 0, "the snoozed ring starts with no tries");
  clearCheckAttempts(morning);
  assert.equal(checkAttemptsFor(morning, T0 + 5).startedAt, T0 + 5, "cleared");
  resetCheckAttemptsForTests();
});

test("the ringing screen fixes the run at check start, renders the checks under it, and clears it on leave and unmount", () => {
  const screen = read("../app/alarm/ringing.tsx");
  assert.match(screen, /setCheckRun\(\(run\) => run \?\? \{ progressKey, runKey: checkRunKey\(progressKey, openedAt\.getTime\(\)\) \}\)/);
  // Both ways into the checks fix the run first: the slide and the AlarmKit launch.
  assert.match(screen, /if \(plan\.nextPhase === "checks"\) beginCheckRun\(\);\n\s+setPhase\(plan\.nextPhase\);/);
  assert.match(screen, /if \(checks\.length\) beginCheckRun\(\);\n\s+setPhase\(checks\.length \? "checks" : "recital"\);/);
  // The checks use only the fixed keys, so a sign-in or a late native read can't remount them.
  const checks = screen.slice(screen.indexOf('if (phase === "checks" && alarm && checkRun)'), screen.indexOf('if (phase === "recital" && recital)'));
  assert.match(checks, /key=\{checkRun\.runKey\}/);
  assert.match(checks, /progressKey=\{checkRun\.progressKey\}/);
  assert.match(checks, /runKey=\{checkRun\.runKey\}/);
  assert.doesNotMatch(checks, /\{progressKey\}/);
  // Cleared on leave and when the screen goes away (snooze, Home, crash reset).
  assert.match(screen, /if \(checkRun\) clearCheckAttempts\(checkRun\.runKey\);/);
  assert.match(screen, /return \(\) => clearCheckAttempts\(runKey\);/);
});
