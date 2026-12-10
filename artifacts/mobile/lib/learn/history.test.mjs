// Learning history (settlement 1.6.0, migration 022): the entry shape the server returns and
// rebuildProgress(), which turns a history into per-passage progress with the shared rules.
// The mastery cases (mastery-cases.json) run through history entries here, as the server would
// return them after settling each step.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { masteryReached, passageStatus, progressKey, rebuildProgress, recallAttemptFromRequest } from "./scheduler.ts";
import { LEARNING_FUNCTIONS, LEARNING_HISTORY_PAGE_MAX } from "../contracts/reward-settlement.ts";

const { cases } = JSON.parse(fs.readFileSync(new URL("./mastery-cases.json", import.meta.url), "utf8"));
const SQL_TEST = fs.readFileSync(new URL("../../supabase/tests/sql/022_learning_history.test.sql", import.meta.url), "utf8");
const MIGRATION = fs.readFileSync(new URL("../../supabase/migrations/022_learning_history.sql", import.meta.url), "utf8");
const UNIT = "rooted-in-the-word/unit-01";

/** The keys of an entry per activity type, as migration 022 projects them (top level and nested). */
export const ENTRY_KEYS = {
  lesson: ["activitySessionId", "activityType", "completed", "edition", "localDate", "passagePath", "unaidedRecallScore"],
  review: ["activitySessionId", "activityType", "completed", "edition", "localDate", "passagePath", "passed", "recallScore"],
  alarm_recital: ["activitySessionId", "activityType", "evidence", "localDate", "mode", "occurrence", "outcome", "scripture"],
};
const NESTED_KEYS = { occurrence: ["kind"], scripture: ["edition", "passagePath"], evidence: ["hintsUsed", "method", "score"] };

/** A history entry for a mastery-cases step, as the server projects the settled request. */
function entryFor(step, sessionId) {
  const passagePath = `${UNIT}/${step.passage ?? "jhn-3-16"}`;
  const edition = step.edition ?? "engwebp";
  const completed = step.completed ?? true;
  const base = { activitySessionId: sessionId, localDate: step.date };
  if (step.kind === "lesson") return { ...base, activityType: "lesson", passagePath, edition, completed, unaidedRecallScore: step.score };
  if (step.kind === "review") {
    return { ...base, activityType: "review", passagePath, edition, completed, recallScore: step.score, passed: step.passed ?? true };
  }
  return {
    ...base,
    activityType: "alarm_recital",
    occurrence: { kind: step.ring ?? "scheduled" },
    mode: step.mode ?? "memory",
    outcome: step.outcome,
    scripture: { passagePath, edition },
    evidence: { method: step.method ?? "speech", score: step.score, hintsUsed: step.hints ?? 0 },
  };
}

test("the contract names the RPC and the page cap the migration uses", () => {
  assert.equal(LEARNING_FUNCTIONS.getLearningHistory, "get_learning_history");
  assert.equal(LEARNING_HISTORY_PAGE_MAX, 500);
  assert.match(MIGRATION, /page_size integer := 500;/);
  assert.match(MIGRATION, /least\(500, /);
  assert.match(MIGRATION, /create function public\.get_learning_history\(request jsonb default '\{\}'::jsonb\)/);
});

test("the SQL test checks the same entry keys", () => {
  for (const [type, keys] of Object.entries(ENTRY_KEYS)) {
    assert.ok(SQL_TEST.includes(`'${type}', '${JSON.stringify(keys)}'`), `${type} keys in the SQL test`);
  }
  for (const [field, keys] of Object.entries(NESTED_KEYS)) {
    assert.ok(SQL_TEST.includes(`'${field}', '${JSON.stringify(keys)}'`), `${field} keys in the SQL test`);
  }
});

test("entries map to the same attempts as the full requests", () => {
  for (const c of cases) {
    c.steps.forEach((step, i) => {
      const entry = entryFor(step, `${c.name}#${i}`);
      const keys = Object.keys(entry).sort();
      assert.deepEqual(keys, ENTRY_KEYS[entry.activityType], `${c.name} step ${i} keys`);
      const mapped = recallAttemptFromRequest(entry, entry.localDate);
      if (step.kind === "alarm" && (step.ring === "test")) assert.equal(mapped, null);
      else assert.equal(mapped.passagePath, `${UNIT}/${step.passage ?? "jhn-3-16"}`);
    });
  }
});

test("rebuildProgress reaches the milestones each mastery case pays", () => {
  for (const c of cases) {
    const entries = c.steps.map((step, i) => entryFor(step, `${c.name}#${i}`));
    const progress = rebuildProgress(entries);
    const paid = new Set(c.steps.flatMap((step) => step.expect.map((k) => `${k}|${UNIT}/${step.passage ?? "jhn-3-16"}`)));
    for (const p of progress.values()) {
      const reached = masteryReached(p.successDays);
      if (reached.mastered) assert.ok(paid.has(`verse_mastered|${p.passagePath}`), `${c.name}: ${p.passagePath} mastered`);
      if (reached.retained) assert.ok(paid.has(`retention_confirmed|${p.passagePath}`), `${c.name}: ${p.passagePath} retained`);
    }
    for (const key of paid) {
      const [kind, path] = key.split("|");
      const any = [...progress.values()].some((p) => p.passagePath === path && (kind === "verse_mastered" ? p.masteredOn : p.retainedOn));
      assert.ok(any, `${c.name}: ${key} reached by some edition`);
    }
  }
});

test("rebuildProgress is deterministic and ignores replays", () => {
  const steps = cases.find((c) => c.name.startsWith("retention needs")).steps;
  const entries = steps.map((s, i) => entryFor(s, `r#${i}`));
  const once = rebuildProgress(entries);
  const twice = rebuildProgress([...entries, ...entries]);
  assert.deepEqual([...twice.entries()], [...once.entries()]);
  const p = once.get(progressKey(`${UNIT}/jhn-3-16`, "engwebp"));
  assert.equal(passageStatus(p), "retained");
  assert.equal(p.learnedOn, "2026-11-01");
  assert.deepEqual(rebuildProgress([]), new Map());
});
