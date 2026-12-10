// The alarm recital on the new scorer (BW-G2-08): modes and pass marks, the outcome per attempt,
// the occurrence from the ring, and a settlement body with scores only. Verse text comes from the
// Unit 1 fixture (transformed for attempts), never typed by hand.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  alarmAttemptOutcome,
  alarmRecitalBody,
  alarmRecitalMode,
  occurrenceFromRing,
  scoreAlarmRecital,
} from "./alarmRecital.ts";
import { occurrenceIdFor } from "../features/alarm/occurrenceId.ts";
import { ALARM_OCCURRENCE_TEST_VECTORS } from "./contracts/ids.ts";
import { SCORING_VERSION } from "./learn/recital.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const verse = (book, chapter, v) => bundle.verses.find((x) => x.book === book && x.chapter === chapter && x.verse === v).text;
const JOHN = verse("JHN", 3, 16);
const FIRST_JOHN = verse("1JN", 4, 19);
const words = (t) => t.split(/\s+/);
const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}'’\s]/gu, "").replace(/\s+/g, " ").trim();

test("modes: memory is the unaided alarm mark, declare the reading mark", () => {
  assert.equal(alarmRecitalMode("memory"), "alarm_memory");
  assert.equal(alarmRecitalMode("declare"), "practice");
  assert.equal(scoreAlarmRecital(JOHN, JOHN, "memory", "speech").passMark, 0.85);
  assert.equal(scoreAlarmRecital(JOHN, JOHN, "declare", "speech").passMark, 0.7);
});

test("a transcriber's version of the verse passes; the words in reverse fail (the old matcher passed them)", () => {
  const ok = scoreAlarmRecital(JOHN, `John three sixteen ${plain(JOHN)}`, "memory", "speech");
  assert.equal(ok.score, 1);
  assert.equal(alarmAttemptOutcome("memory", ok), "recited_passed");
  const reversed = scoreAlarmRecital(JOHN, words(JOHN).reverse().join(" "), "memory", "speech");
  assert.equal(reversed.passed, false);
  assert.equal(alarmAttemptOutcome("memory", reversed), "recited_failed");
});

test("legacy verses in other translations still score fairly (contractions and noise)", () => {
  const typed = scoreAlarmRecital(FIRST_JOHN, "we love him because he first loved us", "memory", "typed");
  assert.equal(typed.passed, true);
  const slip = scoreAlarmRecital(FIRST_JOHN, words(FIRST_JOHN).filter((_, i) => i !== 5).join(" "), "memory", "speech");
  assert.equal(slip.passed, true, "one slip on an 8-word verse passes");
});

test("declare: read through is `declared`; a short read is not an outcome yet; nothing heard never is", () => {
  const read = scoreAlarmRecital(JOHN, JOHN, "declare", "speech");
  assert.equal(alarmAttemptOutcome("declare", read), "declared");
  const short = scoreAlarmRecital(JOHN, words(JOHN).slice(0, 6).join(" "), "declare", "speech");
  assert.equal(alarmAttemptOutcome("declare", short), null);
  const silent = scoreAlarmRecital(JOHN, "um", "memory", "speech");
  assert.equal(alarmAttemptOutcome("memory", silent), null);
});

test("the occurrence comes from the ring, checked against the IDs contract", () => {
  const v = ALARM_OCCURRENCE_TEST_VECTORS[0];
  const scheduled = occurrenceFromRing(
    { alarmId: v.alarmId, occurrenceId: v.occurrenceId, scheduledForUtc: v.scheduledForUtc, snoozeCount: "2" },
    occurrenceIdFor,
  );
  assert.deepEqual(scheduled, { occurrenceId: v.occurrenceId, alarmId: v.alarmId, scheduledForUtc: v.scheduledForUtc, kind: "scheduled", snoozeCount: 2 });
  const testRing = occurrenceFromRing({ alarmId: v.alarmId, occurrenceId: "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b", isTest: "true" }, occurrenceIdFor);
  assert.equal(testRing.kind, "test");
  assert.equal(testRing.scheduledForUtc, null);
  // Not settleable: no occurrence, a forged id, a bad time, a bad uuid.
  assert.equal(occurrenceFromRing({ alarmId: v.alarmId }, occurrenceIdFor), null);
  assert.equal(occurrenceFromRing({ alarmId: v.alarmId, occurrenceId: "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b", scheduledForUtc: v.scheduledForUtc }, occurrenceIdFor), null);
  assert.equal(occurrenceFromRing({ alarmId: v.alarmId, occurrenceId: v.occurrenceId, scheduledForUtc: "2026-12-08T06:30:15Z" }, occurrenceIdFor), null);
  assert.equal(occurrenceFromRing({ alarmId: "nope", occurrenceId: v.occurrenceId, scheduledForUtc: v.scheduledForUtc }, occurrenceIdFor), null);
  assert.equal(occurrenceFromRing({ ...scheduled, occurrenceId: v.occurrenceId, scheduledForUtc: v.scheduledForUtc, snoozeCount: "-3" }, occurrenceIdFor).snoozeCount, 0);
});

test("the settlement body: scores only, scripture null, the scoring version recorded", () => {
  const v = ALARM_OCCURRENCE_TEST_VECTORS[0];
  const occurrence = occurrenceFromRing({ alarmId: v.alarmId, occurrenceId: v.occurrenceId, scheduledForUtc: v.scheduledForUtc }, occurrenceIdFor);
  const attempt = plain(JOHN);
  const result = scoreAlarmRecital(JOHN, attempt, "memory", "typed");
  const body = alarmRecitalBody({
    occurrence, verseMode: "memory", outcome: alarmAttemptOutcome("memory", result), result, attempt: 2, scoredOffline: true,
    activitySessionId: "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b", startedAtUtc: "2026-12-08T06:31:00.000Z", completedAtUtc: "2026-12-08T06:33:00.000Z",
  });
  assert.deepEqual(body, {
    activitySessionId: "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b",
    startedAtUtc: "2026-12-08T06:31:00.000Z",
    completedAtUtc: "2026-12-08T06:33:00.000Z",
    occurrence,
    mode: "memory",
    outcome: "recited_passed",
    scripture: null,
    evidence: { method: "typed", score: 1, passMark: 0.85, scoredOffline: true, attempts: 2, hintsUsed: 0, scoringVersion: SCORING_VERSION },
  });
  assert.ok(!JSON.stringify(body).includes(attempt.slice(0, 15)), "no transcript");
});

test("stop first: nothing on the stop path depends on the recital, and the recital silences the alarm", () => {
  const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
  // The stop path never imports scoring, learning or settlement code (D-003: stopping never waits on them).
  for (const path of ["./alarmStopPath.ts", "./alarmDismissal.ts"]) {
    const source = read(path);
    assert.doesNotMatch(source, /alarmRecital|\/learn\/|settlement/, `${path} stays independent of the recital`);
  }
  // The legacy matcher and its single 0.70 threshold are gone.
  assert.equal(fs.existsSync(new URL("../utils/verseMatch.ts", import.meta.url)), false);
  assert.equal(fs.existsSync(new URL("../components/recital/AnalyzingVerse.tsx", import.meta.url)), false);
  // A verse recital stops the sound when it begins, after the slide or after the wake-up checks (D-024).
  const ringing = read("../app/alarm/ringing.tsx");
  assert.match(ringing, /if \(phase === "recital" && alarmType === "verse"\) void stopAlarm\(\);/);
  // The flow settles scores only, and writes no legacy history, stats or streak
  // (rule 7; QA-03: settlement is the only writer). No transcript leaves it.
  const flow = read("../components/recital/RecitalFlow.tsx");
  assert.doesNotMatch(flow, /recordWakeEvent|wake_history|verse_stats|from\("streaks"\)|incrementStreak|recitalTranscript/);
  assert.doesNotMatch(flow, /0\.70?\b/);
});
