// The recall, mastery and review scheduler (BW-G2-05): the playbook's statuses and intervals,
// idempotent replays, late offline attempts, daily plans and the alarm's verse, on Unit 1 paths.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  MASTERY_RULES,
  REVIEW_INTERVALS_DAYS,
  addDays,
  applyAttempt,
  daysBetween,
  emptyProgress,
  isDue,
  overdueDays,
  passageStatus,
  pickAlarmPassage,
  planDay,
  progressKey,
} from "./scheduler.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const EDITION = "engwebp";
const PATHS = bundle.unit.passages.map((slug) => bundle.passages.find((p) => p.slug === slug).path);
const DIFFICULTY = Object.fromEntries(bundle.passages.map((p) => [p.path, p.difficulty]));
const D0 = "2026-12-01";

let n = 0;
function attempt(source, localDate, scoreValue, extra = {}) {
  n += 1;
  return {
    activitySessionId: `s-${n}`,
    source,
    localDate,
    edition: EDITION,
    completed: true,
    score: scoreValue,
    passed: scoreValue !== null && scoreValue >= 0.9,
    hintsUsed: 0,
    ...extra,
  };
}

function run(progress, ...attempts) {
  const milestones = [];
  for (const a of attempts) {
    const r = applyAttempt(progress, a);
    progress = r.progress;
    milestones.push(...r.milestones);
  }
  return { progress, milestones };
}

test("dates: add, difference, month and year ends", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-08", 1), "2026-03-09");
  assert.equal(daysBetween("2026-12-01", "2026-12-31"), 30);
  assert.throws(() => addDays("12/01/2026", 1), /not a local date/);
});

test("the full lifecycle: new, learning, practicing, memorized, retained on the 1-3-7-14 schedule", () => {
  const path = PATHS[0];
  let p = emptyProgress(path, EDITION);
  assert.equal(passageStatus(p), "new");
  assert.equal(isDue(p, D0), false);

  ({ progress: p } = run(p, attempt("lesson", D0, null)));
  assert.equal(passageStatus(p), "learning");
  assert.equal(p.dueOn, addDays(D0, 1));

  let r = run(p, attempt("review", addDays(D0, 1), 0.8, { passed: false }));
  p = r.progress;
  assert.equal(passageStatus(p), "practicing");
  assert.equal(p.step, 0);
  assert.equal(p.dueOn, addDays(D0, 2));

  r = run(p, attempt("review", addDays(D0, 2), 0.95));
  p = r.progress;
  assert.equal(passageStatus(p), "practicing", "one successful day is not memorized");
  assert.equal(p.dueOn, addDays(D0, 2 + REVIEW_INTERVALS_DAYS[1]));

  r = run(p, attempt("review", addDays(D0, 5), 1));
  p = r.progress;
  assert.equal(passageStatus(p), "memorized");
  assert.deepEqual(r.milestones, ["verse_mastered"]);
  assert.equal(p.masteredOn, addDays(D0, 5));
  assert.equal(p.dueOn, addDays(D0, 5 + REVIEW_INTERVALS_DAYS[2]));

  r = run(p, attempt("review", addDays(D0, 12), 0.92));
  p = r.progress;
  assert.deepEqual(r.milestones, [], "7 days is too soon for retention");
  assert.equal(p.dueOn, addDays(D0, 12 + 14));

  r = run(p, attempt("review", addDays(D0, 26), 0.97));
  p = r.progress;
  assert.deepEqual(r.milestones, ["retention_confirmed"]);
  assert.equal(passageStatus(p), "retained");
  assert.equal(p.dueOn, addDays(D0, 26 + 30));

  r = run(p, attempt("review", addDays(D0, 56), 1));
  assert.deepEqual(r.milestones, [], "milestones come once");
});

test("a lesson with a strong unaided recall starts practising; mastery needs a second day", () => {
  const same = run(
    emptyProgress(PATHS[1], EDITION),
    attempt("lesson", D0, 1),
    attempt("review", D0, 1),
    attempt("alarm_memory", D0, 1),
  ).progress;
  assert.equal(passageStatus(same), "practicing");
  assert.deepEqual(same.successDays, [D0]);
  assert.equal(same.dueOn, addDays(D0, 1), "early successes keep the first due date");
  const next = applyAttempt(same, attempt("alarm_memory", addDays(D0, 1), 0.9));
  assert.deepEqual(next.milestones, ["verse_mastered"]);
});

test("replaying a completion changes nothing", () => {
  const a = attempt("lesson", D0, 0.95);
  const once = applyAttempt(emptyProgress(PATHS[0], EDITION), a);
  const twice = applyAttempt(once.progress, a);
  assert.equal(twice.changed, false);
  assert.deepEqual(twice.progress, once.progress);
  assert.deepEqual(twice.milestones, []);
});

test("declare-mode alarms, hinted recalls and practice are never mastery evidence", () => {
  let p = run(emptyProgress(PATHS[2], EDITION), attempt("lesson", D0, null)).progress;
  for (let d = 1; d <= 5; d++) {
    p = run(
      p,
      attempt("alarm_declare", addDays(D0, d), 1),
      attempt("review", addDays(D0, d), 1, { hintsUsed: 1 }),
      attempt("practice", addDays(D0, d), 1),
    ).progress;
  }
  assert.equal(passageStatus(p), "learning");
  assert.equal(p.unaidedAttempts, 0);
  assert.deepEqual(p.successDays, []);
  assert.equal(p.dueOn, addDays(D0, 1), "nothing moved the schedule");
});

test("an incomplete lesson doesn't count as learned", () => {
  const p = applyAttempt(emptyProgress(PATHS[0], EDITION), attempt("lesson", D0, null, { completed: false })).progress;
  assert.equal(passageStatus(p), "new");
  assert.equal(p.dueOn, null);
});

test("failure goes back to the first interval; a partial steps back one; milestones stay", () => {
  let p = run(
    emptyProgress(PATHS[0], EDITION),
    attempt("lesson", D0, 1),
    attempt("review", addDays(D0, 1), 1),
    attempt("review", addDays(D0, 4), 1),
  ).progress;
  assert.equal(p.step, 2);
  assert.equal(passageStatus(p), "memorized");

  p = applyAttempt(p, attempt("review", addDays(D0, 11), 0.8, { passed: false })).progress;
  assert.equal(p.step, 1);
  assert.equal(p.dueOn, addDays(D0, 11 + 3));
  assert.equal(p.lastBand, "practice");

  p = applyAttempt(p, attempt("alarm_memory", addDays(D0, 14), 0.4, { passed: false })).progress;
  assert.equal(p.step, 0);
  assert.equal(p.dueOn, addDays(D0, 15));
  assert.equal(p.lapses, 1);
  assert.equal(passageStatus(p), "memorized", "earned progress is never erased");
  assert.equal(p.masteredOn, addDays(D0, 1));
});

test("a pass below 0.9 (an alarm pass at 0.86) is a partial, not a step up", () => {
  let p = run(emptyProgress(PATHS[0], EDITION), attempt("lesson", D0, null), attempt("review", addDays(D0, 1), 1)).progress;
  const step = p.step;
  p = applyAttempt(p, attempt("alarm_memory", p.dueOn, 0.86, { passed: true })).progress;
  assert.equal(p.step, Math.max(0, step - 1));
  assert.ok(MASTERY_RULES.successScore > 0.86);
});

test("an early weak recall shortens the schedule", () => {
  let p = run(emptyProgress(PATHS[0], EDITION), attempt("lesson", D0, 1), attempt("review", addDays(D0, 1), 1)).progress;
  assert.equal(p.dueOn, addDays(D0, 4));
  p = applyAttempt(p, attempt("alarm_memory", addDays(D0, 2), 0.5, { passed: false })).progress;
  assert.equal(p.dueOn, addDays(D0, 3));
});

test("late offline attempts count for mastery but don't move the schedule back", () => {
  let p = run(emptyProgress(PATHS[3], EDITION), attempt("lesson", D0, null), attempt("review", addDays(D0, 3), 1)).progress;
  const due = p.dueOn;
  // A recital from day 1 reaches the device's queue only now.
  const r = applyAttempt(p, attempt("alarm_memory", addDays(D0, 1), 1));
  p = r.progress;
  assert.deepEqual(r.milestones, ["verse_mastered"]);
  assert.equal(p.dueOn, due);
  assert.deepEqual(p.successDays, [addDays(D0, 1), addDays(D0, 3)]);
  assert.equal(p.lastScheduledOn, addDays(D0, 3));
});

test("progress is per edition: another translation starts fresh", () => {
  assert.notEqual(progressKey(PATHS[0], "engwebp"), progressKey(PATHS[0], "engkjv"));
  assert.throws(() => applyAttempt(emptyProgress(PATHS[0], "engkjv"), attempt("lesson", D0, null)), /edition/);
  const plan = planDay({
    progress: [run(emptyProgress(PATHS[0], "engkjv"), { ...attempt("lesson", D0, null), edition: "engkjv" }).progress],
    passageOrder: PATHS,
    edition: EDITION,
    today: D0,
  });
  assert.equal(plan.lesson.passagePath, PATHS[0], "KJV progress doesn't count for WEB");
});

test("session memory is bounded", () => {
  let p = emptyProgress(PATHS[0], EDITION);
  for (let i = 0; i < 250; i++) p = applyAttempt(p, attempt("practice", D0, null)).progress;
  assert.equal(p.appliedSessions.length, 200);
});

// ---------------------------------------------------------------------------
// Planning

function learned(path, day, extra = []) {
  return run(emptyProgress(path, EDITION), attempt("lesson", day, null), ...extra).progress;
}

test("a new learner's day: no reviews, the first lesson", () => {
  const plan = planDay({ progress: [], passageOrder: PATHS, edition: EDITION, today: D0, difficulty: DIFFICULTY });
  assert.deepEqual(plan.reviews, []);
  assert.equal(plan.lesson.passagePath, PATHS[0]);
  assert.equal(plan.lesson.reason, "new");
  assert.equal(plan.lesson.id, `lesson:${PATHS[0]}@${EDITION}:${D0}`);
  assert.equal(plan.lesson.difficulty, 2);
});

test("reviews: oldest due first, then easier, then teaching order; ids are stable", () => {
  const today = addDays(D0, 10);
  const progress = [
    learned(PATHS[0], addDays(D0, 8)), // due D0+9
    learned(PATHS[1], addDays(D0, 4)), // due D0+5 (oldest)
    learned(PATHS[5], addDays(D0, 8)), // due D0+9, difficulty 5
    learned(PATHS[2], addDays(D0, 9)), // due D0+10 (today)
    learned(PATHS[3], addDays(D0, 10)), // due tomorrow
  ];
  const input = { progress, passageOrder: PATHS, edition: EDITION, today, difficulty: DIFFICULTY };
  const plan = planDay(input);
  assert.deepEqual(plan.reviews.map((r) => r.passagePath), [PATHS[1], PATHS[0], PATHS[5], PATHS[2]]);
  assert.deepEqual(plan.reviews.map((r) => r.reason), ["overdue", "overdue", "overdue", "due"]);
  assert.equal(plan.lesson.passagePath, PATHS[4], "the next unlearned passage in order");
  assert.deepEqual(planDay(input), plan, "deterministic");
  assert.equal(overdueDays(progress[1], today), 5);
});

test("daily doses: reviews are capped and new lessons wait when reviews pile up", () => {
  const many = Array.from({ length: 10 }, (_, i) => learned(`rooted-in-the-word/unit-01/p-${i}`, D0));
  const order = many.map((p) => p.passagePath).concat(["rooted-in-the-word/unit-01/next"]);
  const plan = planDay({ progress: many, passageOrder: order, edition: EDITION, today: addDays(D0, 2), maxReviews: 3 });
  assert.equal(plan.reviews.length, 3);
  assert.equal(plan.deferredReviews, 7);
  assert.equal(plan.lesson, null);
  const few = planDay({ progress: many.slice(0, 2), passageOrder: order, edition: EDITION, today: addDays(D0, 2) });
  assert.equal(few.lesson.passagePath, order[2]);
});

test("everything learned and nothing due: an empty day", () => {
  const progress = PATHS.map((p) => learned(p, D0));
  const plan = planDay({ progress, passageOrder: PATHS, edition: EDITION, today: D0 });
  assert.deepEqual(plan, { reviews: [], lesson: null, deferredReviews: 0 });
});

test("alarm verse: a new user gets the first passage in Declare mode, never a hidden-text challenge", () => {
  assert.deepEqual(pickAlarmPassage({ progress: [], passageOrder: PATHS, edition: EDITION, today: D0 }), {
    passagePath: PATHS[0], edition: EDITION, mode: "declare", reason: "first_passage",
  });
  const onlyLearned = [learned(PATHS[0], D0), learned(PATHS[1], D0)];
  const pick = pickAlarmPassage({ progress: onlyLearned, passageOrder: PATHS, edition: EDITION, today: D0 });
  assert.equal(pick.mode, "declare");
  assert.equal(pick.passagePath, PATHS[1]);
  assert.equal(pickAlarmPassage({ progress: [], passageOrder: [], edition: EDITION, today: D0 }), null);
});

test("alarm verse: a practised passage in Memory mode, due ones first", () => {
  const a = learned(PATHS[0], D0, [attempt("review", addDays(D0, 1), 1)]); // due D0+4
  const b = learned(PATHS[1], D0, [attempt("review", addDays(D0, 1), 0.5, { passed: false })]); // due D0+2
  const pick = pickAlarmPassage({ progress: [a, b], passageOrder: PATHS, edition: EDITION, today: addDays(D0, 2) });
  assert.deepEqual(pick, { passagePath: PATHS[1], edition: EDITION, mode: "memory", reason: "due_review" });
  const early = pickAlarmPassage({ progress: [a], passageOrder: PATHS, edition: EDITION, today: addDays(D0, 2) });
  assert.equal(early.reason, "practiced");
  assert.equal(early.mode, "memory");
});
