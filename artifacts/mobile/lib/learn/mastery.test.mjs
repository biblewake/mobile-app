// Mastery and retention bonuses (BW-G2-05, settlement 1.5.0): the shared cases in
// mastery-cases.json through recallAttemptFromRequest + applyAttempt, the same cases the SQL
// test runs through the settle_* RPCs (migration 021). The SQL test must embed the file verbatim.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { applyAttempt, emptyProgress, masteryReached, progressKey, recallAttemptFromRequest } from "./scheduler.ts";

const CASES_TEXT = fs.readFileSync(new URL("./mastery-cases.json", import.meta.url), "utf8");
const { cases } = JSON.parse(CASES_TEXT);
const SQL_TEST = fs.readFileSync(new URL("../../supabase/tests/sql/021_mastery_bonuses.test.sql", import.meta.url), "utf8");
const MIGRATION = fs.readFileSync(new URL("../../supabase/migrations/021_mastery_bonuses.sql", import.meta.url), "utf8");
const UNIT = "rooted-in-the-word/unit-01";

/** The request a step stands for, with the defaults the cases file describes. */
export function requestFor(step, sessionId) {
  const passagePath = `${UNIT}/${step.passage ?? "jhn-3-16"}`;
  const edition = step.edition ?? "engwebp";
  const completed = step.completed ?? true;
  const base = { activitySessionId: sessionId, contentVersionRef: `${UNIT}@1` };
  if (step.kind === "lesson") {
    return { ...base, activityType: "lesson", passagePath, edition, completed, exercisesCompleted: 8, exercisesTotal: 8,
      hintsUsed: 2, unaidedRecallScore: step.score };
  }
  if (step.kind === "review") {
    return { ...base, activityType: "review", passagePath, edition, wasScheduled: true, completed,
      recallScore: step.score, passed: step.passed ?? true, hintsUsed: 1 };
  }
  return {
    activitySessionId: sessionId,
    activityType: "alarm_recital",
    occurrence: { kind: step.ring ?? "scheduled", snoozeCount: 0 },
    mode: step.mode ?? "memory",
    outcome: step.outcome,
    scripture: { passagePath, contentVersionRef: `${UNIT}@1`, edition },
    evidence: { method: step.method ?? "speech", score: step.score, passMark: 0.85, scoredOffline: false,
      attempts: 1, hintsUsed: step.hints ?? 0 },
  };
}

test("the SQL test runs exactly these cases", () => {
  // Windows checkouts may turn LF into CRLF in either file: compare with LF line endings.
  const lf = (text) => text.replace(/\r\n/g, "\n");
  const m = lf(SQL_TEST).match(/\$cases\$\n([\s\S]*?)\n\$cases\$/);
  assert.ok(m, "the SQL test has a $cases$ block");
  assert.equal(m[1], lf(CASES_TEXT).trimEnd());
});

test("the migration uses the same thresholds as MASTERY_RULES", () => {
  assert.equal((MIGRATION.match(/>= 0\.9\b/g) ?? []).length, 3, "lesson, review and alarm success at 0.9");
  assert.match(MIGRATION, /days\[i \+ 1\] - days\[i\] >= 14\b/);
  assert.match(MIGRATION, /day_count < 2\b/);
});

for (const c of cases) {
  test(`case: ${c.name}`, () => {
    const progress = new Map();
    const paid = new Set();
    const applied = [];
    c.steps.forEach((step, i) => {
      const request = requestFor(step, `${c.name}#${i}`);
      const mapped = recallAttemptFromRequest(request, step.date);
      let bonuses = [];
      if (mapped) {
        const key = progressKey(mapped.passagePath, mapped.attempt.edition);
        const before = progress.get(key) ?? emptyProgress(mapped.passagePath, mapped.attempt.edition);
        const r = applyAttempt(before, mapped.attempt);
        progress.set(key, r.progress);
        applied.push([key, mapped.attempt]);
        // Settlement pays each bonus once per user, kind and passage (any edition).
        bonuses = r.milestones.filter((kind) => !paid.has(`${kind}|${mapped.passagePath}`));
        bonuses.forEach((kind) => paid.add(`${kind}|${mapped.passagePath}`));
      }
      assert.deepEqual(bonuses, step.expect, `step ${i} (${step.kind} ${step.date})`);
    });
    // Replays change nothing.
    for (const [key, attempt] of applied) {
      const r = applyAttempt(progress.get(key), attempt);
      assert.equal(r.changed, false);
      assert.deepEqual(r.milestones, []);
    }
  });
}

test("masteryReached depends only on the set of days", () => {
  assert.deepEqual(masteryReached([]), { mastered: false, retained: false });
  assert.deepEqual(masteryReached(["2026-11-01", "2026-11-01"]), { mastered: false, retained: false });
  assert.deepEqual(masteryReached(["2026-11-02", "2026-11-01"]), { mastered: true, retained: false });
  assert.deepEqual(masteryReached(["2026-11-01", "2026-11-02", "2026-11-16"]), { mastered: true, retained: true });
  assert.deepEqual(masteryReached(["2026-11-01", "2026-11-02", "2026-11-15"]), { mastered: true, retained: false });
  assert.deepEqual(masteryReached(["2026-11-01", "2026-11-20", "2026-11-21"]), { mastered: true, retained: false });
  assert.deepEqual(masteryReached(["2026-11-16", "2026-11-02", "2026-11-01"]), masteryReached(["2026-11-01", "2026-11-02", "2026-11-16"]));
});

test("request mapping: what isn't a passage attempt", () => {
  const alarm = requestFor({ kind: "alarm", date: "2026-11-01", score: 1, outcome: "recited_passed" }, "x");
  assert.equal(recallAttemptFromRequest({ ...alarm, occurrence: { ...alarm.occurrence, kind: "test" } }, "2026-11-01"), null);
  assert.equal(recallAttemptFromRequest({ ...alarm, mode: "normal" }, "2026-11-01"), null);
  assert.equal(recallAttemptFromRequest({ ...alarm, scripture: null }, "2026-11-01"), null);
  assert.equal(recallAttemptFromRequest({ ...alarm, scripture: { ...alarm.scripture, passagePath: null } }, "2026-11-01"), null);
  const declare = recallAttemptFromRequest({ ...alarm, mode: "declare", outcome: "declared" }, "2026-11-01");
  assert.equal(declare.attempt.source, "alarm_declare");
  const lesson = recallAttemptFromRequest(requestFor({ kind: "lesson", date: "2026-11-01", score: null }, "y"), "2026-11-01");
  assert.equal(lesson.attempt.score, null);
  assert.equal(lesson.attempt.passed, false);
  assert.equal(lesson.attempt.hintsUsed, 0, "the unaided recall score is hint-free by definition");
});
