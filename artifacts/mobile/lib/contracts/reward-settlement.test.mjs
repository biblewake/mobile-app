/**
 * Executable spec for the reward settlement contract. `createFakeSettlement`
 * is an in-memory model of the server functions that follows every rule in
 * docs/contracts/reward-settlement.md; the worked examples there are the
 * tests below. The real implementation (Postgres RPCs, G2) must pass the same
 * scenarios.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import {
  ACTIVITY_TYPES,
  ALARM_COMPLETION_WINDOW_MS,
  ALARM_OUTCOMES,
  ALARM_OUTCOME_PRECEDENCE,
  ALARM_QUALIFYING_OUTCOMES,
  ALARM_RECITAL_ATTEMPT_OUTCOMES,
  BASE_REWARDS,
  CLOCK_SKEW_TOLERANCE_MS,
  DAILY_REWARD_CAPS,
  ENERGY_CAP,
  NOT_REWARDED_REASONS,
  OFFLINE_REWARD_WINDOW_DAYS,
  RETRYABLE_ERROR_CODES,
  SETTLEMENT_ERROR_CODES,
  SETTLEMENT_FUNCTIONS,
  SETTLEMENT_SCHEMA_VERSION,
  STANDARD_ADVENTURE_ENERGY_COST,
  XP_LEVEL_ANCHORS,
  levelForXp,
  xpForLevel,
} from "./reward-settlement.ts";
import { STREAK_MILESTONES, computeStreak, localDateOf } from "./streak-rules.ts";
import { ALARM_OCCURRENCE_NAMESPACE, UUID_V4_PATTERN, alarmOccurrenceName } from "./ids.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHI = "America/Chicago";

function uuidV5(namespace, name) {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const bytes = createHash("sha1").update(Buffer.concat([ns, Buffer.from(name, "utf8")])).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytes.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const occurrenceIdFor = (alarmId, scheduledForUtc) => uuidV5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId, scheduledForUtc));

// ---------------------------------------------------------------------------
// In-memory model of the server
// ---------------------------------------------------------------------------

function createFakeSettlement() {
  const settlements = new Map(); // activitySessionId -> { userId, bodyHash, record }
  const occurrences = new Map(); // occurrenceId -> { userId, kind, outcome, rewarded }
  const users = new Map(); // userId -> { xp, energy, timeZone, tzSince, activeDays: Map, rewardedPerDay: Map, adventures: Map }

  const user = (userId) => {
    if (!users.has(userId)) {
      users.set(userId, { xp: 0, energy: 0, timeZone: null, tzSince: -Infinity, activeDays: new Map(), rewardedPerDay: new Map(), adventures: new Map() });
    }
    return users.get(userId);
  };

  /** Retries resend the same body; only clientSentAtUtc changes between attempts. */
  const bodyHash = (req) => {
    const { clientSentAtUtc: _ignored, ...rest } = req;
    return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
  };

  const streakFor = (u, serverNow) =>
    computeStreak([...u.activeDays.values()], { instant: serverNow, timeZone: u.timeZone ?? "UTC" });

  const balances = (u) => ({ xpTotal: u.xp, level: levelForXp(u.xp), energy: u.energy, energyCap: ENERGY_CAP });

  const reject = (req, error) => ({
    status: "rejected",
    activitySessionId: req.activitySessionId,
    error,
    retryable: RETRYABLE_ERROR_CODES.includes(error),
  });

  function settle(userId, req, serverNow) {
    if (!userId) return reject(req, "not_authenticated");
    if (req.schemaVersion?.split(".")[0] !== SETTLEMENT_SCHEMA_VERSION.split(".")[0]) return reject(req, "schema_unsupported");
    if (!UUID_V4_PATTERN.test(req.activitySessionId ?? "")) return reject(req, "invalid_id");
    if (!ACTIVITY_TYPES.includes(req.activityType)) return reject(req, "invalid_request");

    const u = user(userId);
    const hash = bodyHash(req);

    // 1. Idempotency: the session id decides.
    const existing = settlements.get(req.activitySessionId);
    if (existing) {
      if (existing.userId !== userId || existing.bodyHash !== hash) return reject(req, "session_conflict");
      return { ...existing.record, replayed: true, milestones: [], balances: balances(u), streak: streakFor(u, serverNow) };
    }

    // 2. Clock skew and attribution.
    const sentAt = Date.parse(req.clientSentAtUtc);
    let skew = serverNow - sentAt;
    if (Math.abs(skew) <= CLOCK_SKEW_TOLERANCE_MS) skew = 0;
    const completedAt = Date.parse(req.completedAtUtc) + skew;
    if (completedAt > serverNow + CLOCK_SKEW_TOLERANCE_MS) return reject(req, "future_timestamp");
    const localDate = localDateOf(Math.min(completedAt, serverNow), req.deviceTimeZone);
    const withinOfflineWindow = serverNow - completedAt <= OFFLINE_REWARD_WINDOW_DAYS * DAY_MS;

    // The stored time zone follows the device, by completion time (single writer: this function).
    if (completedAt >= u.tzSince) {
      u.timeZone = req.deviceTimeZone;
      u.tzSince = completedAt;
    }

    // 3. Eligibility per activity type.
    let qualifiesForStreak = false;
    let reason = null;
    let occurrence = null;
    if (req.activityType === "alarm_recital") {
      const o = req.occurrence;
      if (o.kind === "scheduled") {
        if (!o.scheduledForUtc || occurrenceIdFor(o.alarmId, o.scheduledForUtc) !== o.occurrenceId) return reject(req, "occurrence_mismatch");
      }
      occurrence = occurrences.get(o.occurrenceId);
      if (occurrence && occurrence.userId !== userId) return reject(req, "session_conflict");
      if (o.kind === "test") reason = "test_alarm";
      else if (req.mode === "normal") reason = "normal_alarm";
      else if (!ALARM_QUALIFYING_OUTCOMES.includes(req.outcome)) reason = "outcome_not_qualifying";
      else if (!withinOfflineWindow) reason = "outside_offline_window";
      else if (completedAt - Date.parse(o.scheduledForUtc) > ALARM_COMPLETION_WINDOW_MS) reason = "outside_alarm_window";
      else {
        qualifiesForStreak = true;
        if (occurrence?.rewarded) reason = "already_rewarded_occurrence";
      }
      // Record the occurrence once (test rings are never stored as occurrences for stats).
      if (o.kind === "scheduled") {
        const prev = occurrence;
        const best =
          prev && ALARM_OUTCOME_PRECEDENCE.indexOf(prev.outcome) <= ALARM_OUTCOME_PRECEDENCE.indexOf(req.outcome) ? prev.outcome : req.outcome;
        occurrence = { userId, kind: o.kind, outcome: best, rewarded: prev?.rewarded ?? false };
        occurrences.set(o.occurrenceId, occurrence);
      }
    } else if (req.activityType === "adventure_step") {
      reason = null;
    } else {
      if (!req.completed) reason = "not_completed";
      else if (req.activityType === "review" && !req.wasScheduled) {
        qualifiesForStreak = withinOfflineWindow;
        reason = withinOfflineWindow ? "not_scheduled_review" : "outside_offline_window";
      } else if (!withinOfflineWindow) reason = "outside_offline_window";
      else qualifiesForStreak = true;
    }

    // 4. Daily cap (per local day the activity is attributed to).
    const capKey = `${localDate}|${req.activityType}`;
    if (!reason && req.activityType !== "adventure_step" && (u.rewardedPerDay.get(capKey) ?? 0) >= DAILY_REWARD_CAPS[req.activityType]) {
      reason = "daily_cap_reached";
    }

    const streakBefore = streakFor(u, serverNow);
    const levelBefore = levelForXp(u.xp);

    // 5. Apply, atomically (one user at a time in the real RPC: SELECT ... FOR UPDATE on the balance row).
    const award = [];
    if (req.activityType === "adventure_step") {
      if (req.step === "start") {
        const cost = req.adventureKind === "intro" ? 0 : STANDARD_ADVENTURE_ENERGY_COST;
        if (u.energy < cost || [...u.adventures.values()].some((a) => a === "running")) return reject(req, "not_eligible");
        u.energy -= cost;
        u.adventures.set(req.adventureRunId, "running");
        award.push({ source: "adventure_step", xp: 0, energy: -cost });
      } else {
        if (u.adventures.get(req.adventureRunId) !== "running") return reject(req, "not_eligible");
        u.adventures.set(req.adventureRunId, "claimed");
      }
    } else if (!reason) {
      const base = BASE_REWARDS[req.activityType];
      const energyGained = Math.min(base.energy, ENERGY_CAP - u.energy);
      u.xp += base.xp;
      u.energy += energyGained;
      award.push({ source: req.activityType, xp: base.xp, energy: energyGained });
      u.rewardedPerDay.set(capKey, (u.rewardedPerDay.get(capKey) ?? 0) + 1);
      if (occurrence) occurrence.rewarded = true;
    }
    if (qualifiesForStreak && !u.activeDays.has(localDate)) u.activeDays.set(localDate, { localDate, timeZone: req.deviceTimeZone });

    const streak = streakFor(u, serverNow);
    const milestones = [];
    if (streak.current > streakBefore.current && STREAK_MILESTONES.includes(streak.current)) milestones.push({ kind: "streak_milestone", value: streak.current });
    if (levelForXp(u.xp) > levelBefore) milestones.push({ kind: "level_up", value: levelForXp(u.xp) });

    const record = {
      status: "settled",
      activitySessionId: req.activitySessionId,
      replayed: false,
      localDate,
      timeZone: req.deviceTimeZone,
      rewarded: award.length > 0 && req.activityType !== "adventure_step",
      notRewardedReason: reason,
      award,
      milestones,
      balances: balances(u),
      streak,
      companion: { activeDaysTotal: streak.activeDaysTotal, growthStage: 0 },
      settledAtUtc: new Date(serverNow).toISOString(),
    };
    settlements.set(req.activitySessionId, { userId, bodyHash: hash, record });
    return record;
  }

  /** Insights' recital success rate, from stored occurrences only (contract §Insights). */
  function insights(userId) {
    const mine = [...occurrences.values()].filter((o) => o.userId === userId && o.kind === "scheduled");
    const attempted = mine.filter((o) => ALARM_RECITAL_ATTEMPT_OUTCOMES.includes(o.outcome)).length;
    const passed = mine.filter((o) => o.outcome === "recited_passed").length;
    return { occurrences: mine.length, attempted, passed, successRate: attempted === 0 ? null : passed / attempted };
  }

  return { settle, insights, users, occurrences };
}

// ---------------------------------------------------------------------------
// Request builders
// ---------------------------------------------------------------------------

const USER = "0b6f3c1e-1111-4a5b-8c6d-000000000001";
const INSTALL = "c41e0000-2222-4a5b-8c6d-000000000002";
const ALARM = "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c";
const iso = (ms) => new Date(ms).toISOString();

function base(type, completedAt, { tz = CHI, sentAt = completedAt, id = randomUUID() } = {}) {
  return {
    schemaVersion: SETTLEMENT_SCHEMA_VERSION,
    activityType: type,
    activitySessionId: id,
    installationId: INSTALL,
    startedAtUtc: iso(completedAt - 60_000),
    completedAtUtc: iso(completedAt),
    deviceTimeZone: tz,
    clientCreatedAtUtc: iso(completedAt),
    clientSentAtUtc: iso(sentAt),
    appVersion: "2.0.0",
  };
}

function alarmRecital(scheduledForUtc, completedAt, opts = {}) {
  const { outcome = "recited_passed", kind = "scheduled", mode = "memory", alarmId = ALARM } = opts;
  return {
    ...base("alarm_recital", completedAt, opts),
    occurrence: {
      occurrenceId: kind === "scheduled" ? occurrenceIdFor(alarmId, scheduledForUtc) : randomUUID(),
      alarmId,
      scheduledForUtc: kind === "scheduled" ? scheduledForUtc : null,
      kind,
      snoozeCount: 0,
    },
    mode,
    outcome,
    scripture: {
      passagePath: "rooted-in-the-word/unit-01/jhn-3-16",
      contentVersionRef: "rooted-in-the-word/unit-01@1",
      ref: { book: "JHN", chapter: 3, verse: 16 },
      edition: "engwebp",
    },
    evidence: { method: "speech", score: outcome === "recited_passed" ? 0.93 : 0.4, passMark: 0.8, scoredOffline: false, attempts: 1, hintsUsed: 0 },
  };
}

function lesson(completedAt, opts = {}) {
  return {
    ...base("lesson", completedAt, opts),
    passagePath: "rooted-in-the-word/unit-01/1jn-4-19",
    contentVersionRef: "rooted-in-the-word/unit-01@1",
    edition: "engwebp",
    completed: true,
    exercisesCompleted: 6,
    exercisesTotal: 6,
    hintsUsed: 0,
    unaidedRecallScore: 0.9,
  };
}

// 06:30 Chicago (CST, UTC-6) on 2026-12-08 is 12:30 UTC.
const MON_0630 = "2026-12-08T12:30:00Z";
const MON_0634 = Date.parse("2026-12-08T12:34:00Z");

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test("one server function per activity type", () => {
  assert.deepEqual(Object.keys(SETTLEMENT_FUNCTIONS), [...ACTIVITY_TYPES]);
  assert.deepEqual([...ACTIVITY_TYPES], ["alarm_recital", "lesson", "review", "confession", "adventure_step"]);
});

test("worked example 1 — retry: a repeated request never pays twice", () => {
  const server = createFakeSettlement();
  const req = alarmRecital(MON_0630, MON_0634);
  const first = server.settle(USER, req, MON_0634 + 1000);
  assert.equal(first.rewarded, true);
  assert.deepEqual(first.award, [{ source: "alarm_recital", xp: 20, energy: 20 }]);
  assert.equal(first.balances.xpTotal, 20);
  assert.equal(first.streak.current, 1);

  // The response was lost; the app retries the same body 30 s later.
  const retry = server.settle(USER, { ...req, clientSentAtUtc: iso(MON_0634 + 31_000) }, MON_0634 + 31_000);
  assert.equal(retry.status, "settled");
  assert.equal(retry.replayed, true);
  assert.deepEqual(retry.award, first.award, "the stored award is returned again");
  assert.equal(retry.balances.xpTotal, 20, "balances unchanged");
  assert.equal(retry.streak.current, 1);
  assert.deepEqual(retry.milestones, [], "no milestone replays");
});

test("a reused session id with a different body is a conflict, not a second reward", () => {
  const server = createFakeSettlement();
  const req = lesson(MON_0634);
  server.settle(USER, req, MON_0634);
  const tampered = server.settle(USER, { ...req, hintsUsed: 3 }, MON_0634 + 1000);
  assert.equal(tampered.status, "rejected");
  assert.equal(tampered.error, "session_conflict");
  assert.equal(tampered.retryable, false);
  const otherUser = server.settle("0b6f3c1e-1111-4a5b-8c6d-000000000099", req, MON_0634 + 1000);
  assert.equal(otherUser.error, "session_conflict");
});

test("worked example 2 — offline sync: credit goes to the day it was done", () => {
  const server = createFakeSettlement();
  // Monday's alarm is recited with no network; it syncs Tuesday 09:00 Chicago.
  const mondayReq = alarmRecital(MON_0630, MON_0634, { sentAt: Date.parse("2026-12-09T15:00:00Z") });
  const tuesdayMorning = Date.parse("2026-12-09T15:00:00Z");
  const synced = server.settle(USER, mondayReq, tuesdayMorning);
  assert.equal(synced.localDate, "2026-12-08", "attributed to Monday, not to the sync day");
  assert.equal(synced.rewarded, true);
  assert.equal(synced.streak.status, "at_risk", "Monday counted; Tuesday not done yet");
  assert.equal(synced.streak.current, 1);

  // Tuesday's own alarm still earns: the daily cap is per attributed day.
  const tuesdayReq = alarmRecital("2026-12-09T12:30:00Z", Date.parse("2026-12-09T15:05:00Z"));
  const tuesday = server.settle(USER, tuesdayReq, Date.parse("2026-12-09T15:05:01Z"));
  assert.equal(tuesday.rewarded, true);
  assert.equal(tuesday.streak.current, 2);
  assert.equal(tuesday.balances.xpTotal, 40);
});

test("offline sync beyond the window is recorded but earns nothing", () => {
  const server = createFakeSettlement();
  const done = Date.parse("2026-12-01T15:00:00Z");
  const late = done + (OFFLINE_REWARD_WINDOW_DAYS + 1) * DAY_MS;
  const res = server.settle(USER, lesson(done, { sentAt: late }), late);
  assert.equal(res.rewarded, false);
  assert.equal(res.notRewardedReason, "outside_offline_window");
  assert.equal(res.streak.activeDaysTotal, 0);
});

test("clock skew: a device clock two hours fast is corrected; a future time is rejected", () => {
  const server = createFakeSettlement();
  const serverNow = Date.parse("2026-12-09T05:30:00Z"); // 23:30 Chicago, Tuesday 8 Dec
  const fast = 2 * 60 * 60 * 1000;
  // The device thinks it is 01:30 Wednesday.
  const res = server.settle(USER, lesson(serverNow + fast, { sentAt: serverNow + fast }), serverNow);
  assert.equal(res.localDate, "2026-12-08");
  // A completion time ahead of the device's own send time can't be corrected away.
  const future = server.settle(USER, lesson(serverNow + DAY_MS, { sentAt: serverNow }), serverNow);
  assert.equal(future.error, "future_timestamp");
});

test("worked example 3 — time-zone change: attribution follows the device and the stored zone updates", () => {
  const server = createFakeSettlement();
  server.settle(USER, alarmRecital(MON_0630, MON_0634), MON_0634);
  // Flies overnight to London; Tuesday 07:15 London is 07:15 UTC on 2026-12-09.
  const londonDone = Date.parse("2026-12-09T07:15:00Z");
  const res = server.settle(USER, lesson(londonDone, { tz: "Europe/London" }), londonDone);
  assert.equal(res.localDate, "2026-12-09");
  assert.equal(res.timeZone, "Europe/London");
  assert.equal(server.users.get(USER).timeZone, "Europe/London");
  assert.equal(res.streak.current, 2);
  assert.equal(res.streak.asOfLocalDate, "2026-12-09");
  // A late sync from before the flight does not move the stored zone back.
  server.settle(USER, lesson(MON_0634 + 3600_000, { sentAt: londonDone + 60_000 }), londonDone + 60_000);
  assert.equal(server.users.get(USER).timeZone, "Europe/London");
});

test("§5 bug: test alarms never count for XP, streak or Insights", () => {
  const server = createFakeSettlement();
  const res = server.settle(USER, alarmRecital(null, MON_0634, { kind: "test" }), MON_0634);
  assert.equal(res.status, "settled");
  assert.equal(res.rewarded, false);
  assert.equal(res.notRewardedReason, "test_alarm");
  assert.equal(res.balances.xpTotal, 0);
  assert.equal(res.streak.activeDaysTotal, 0);
  assert.equal(server.insights(USER).occurrences, 0);
});

test("normal alarms and failed recitals are recorded, never rewarded", () => {
  const server = createFakeSettlement();
  const normal = server.settle(USER, alarmRecital(MON_0630, MON_0634, { mode: "normal", outcome: "normal_dismissed" }), MON_0634);
  assert.equal(normal.notRewardedReason, "normal_alarm");
  const failed = server.settle(USER, alarmRecital("2026-12-09T12:30:00Z", Date.parse("2026-12-09T12:33:00Z"), { outcome: "recited_failed" }), Date.parse("2026-12-09T12:33:00Z"));
  assert.equal(failed.notRewardedReason, "outcome_not_qualifying");
  assert.equal(failed.streak.activeDaysTotal, 0);
});

test("§5 bug: two devices settling the same occurrence pay once (no racing writers)", () => {
  const server = createFakeSettlement();
  // The same alarm rings on a phone and a tablet; both have the same occurrence id.
  const phone = alarmRecital(MON_0630, MON_0634);
  const tablet = alarmRecital(MON_0630, MON_0634 + 20_000);
  assert.equal(phone.occurrence.occurrenceId, tablet.occurrence.occurrenceId);
  const a = server.settle(USER, phone, MON_0634 + 30_000);
  const b = server.settle(USER, tablet, MON_0634 + 30_001);
  assert.equal(a.rewarded, true);
  assert.equal(b.rewarded, false);
  assert.equal(b.notRewardedReason, "already_rewarded_occurrence");
  assert.equal(b.balances.xpTotal, 20);
  assert.equal(b.streak.current, 1);
});

test("§5 bug: settlement order doesn't change the final streak or balances", () => {
  const reqs = [
    alarmRecital(MON_0630, MON_0634),
    lesson(MON_0634 + 3600_000),
    alarmRecital("2026-12-09T12:30:00Z", Date.parse("2026-12-09T12:35:00Z")),
    lesson(Date.parse("2026-12-10T20:00:00Z")),
    lesson(Date.parse("2026-12-10T21:00:00Z")),
  ];
  const serverNow = Date.parse("2026-12-10T22:00:00Z");
  const run = (order) => {
    const server = createFakeSettlement();
    let last;
    for (const r of order) last = server.settle(USER, { ...r, clientSentAtUtc: iso(serverNow) }, serverNow);
    return { balances: last.balances, streak: last.streak };
  };
  const forward = run(reqs);
  assert.deepEqual(run([...reqs].reverse()), forward);
  assert.deepEqual(run([reqs[2], reqs[0], reqs[4], reqs[1], reqs[3]]), forward);
  assert.equal(forward.streak.current, 3);
  assert.equal(forward.balances.xpTotal, 20 + 30 + 20 + 30, "the second lesson on 10 Dec hits the daily cap");
});

test("daily caps: extra activity is recorded and still counts for the streak", () => {
  const server = createFakeSettlement();
  const first = server.settle(USER, lesson(MON_0634), MON_0634);
  const second = server.settle(USER, lesson(MON_0634 + 600_000), MON_0634 + 600_000);
  assert.equal(first.rewarded, true);
  assert.equal(second.rewarded, false);
  assert.equal(second.notRewardedReason, "daily_cap_reached");
  assert.equal(second.streak.current, 1);
});

test("a forged scheduled occurrence id is rejected", () => {
  const server = createFakeSettlement();
  const req = alarmRecital(MON_0630, MON_0634);
  req.occurrence.occurrenceId = randomUUID();
  assert.equal(server.settle(USER, req, MON_0634).error, "occurrence_mismatch");
});

test("an alarm recital long after its scheduled time keeps no reward", () => {
  const server = createFakeSettlement();
  const late = Date.parse(MON_0630) + ALARM_COMPLETION_WINDOW_MS + 60_000;
  const res = server.settle(USER, alarmRecital(MON_0630, late), late);
  assert.equal(res.notRewardedReason, "outside_alarm_window");
});

test("§5 bug: Insights success rate stays within 0–100% and counts failures", () => {
  const server = createFakeSettlement();
  let t = Date.parse("2026-11-01T12:30:00Z");
  const outcomes = ["recited_passed", "recited_failed", "stopped_without_recital", "missed", "declared", "recited_passed"];
  for (let i = 0; i < 60; i += 1) {
    const scheduled = new Date(t).toISOString().replace(/:\d\d\.\d{3}Z$/, ":00Z");
    const outcome = outcomes[(i * 7) % outcomes.length];
    server.settle(USER, alarmRecital(scheduled, t + 120_000, { outcome }), t + 120_000);
    // A retry and a second device for some occurrences must not inflate anything.
    if (i % 5 === 0) server.settle(USER, alarmRecital(scheduled, t + 180_000, { outcome: "recited_failed" }), t + 180_000);
    // Test rings in between are never counted.
    server.settle(USER, alarmRecital(null, t + 200_000, { kind: "test" }), t + 200_000);
    t += DAY_MS;
  }
  const s = server.insights(USER);
  assert.equal(s.occurrences, 60, "one row per scheduled occurrence; no test rings");
  assert.ok(s.successRate >= 0 && s.successRate <= 1, `rate ${s.successRate}`);
  assert.ok(s.attempted >= s.passed);
  assert.ok(s.attempted > s.passed, "failures are stored, not dropped");
});

test("occurrence outcome keeps the best result when settled more than once", () => {
  const server = createFakeSettlement();
  server.settle(USER, alarmRecital(MON_0630, MON_0634, { outcome: "recited_failed" }), MON_0634);
  const pass = server.settle(USER, alarmRecital(MON_0630, MON_0634 + 60_000), MON_0634 + 60_000);
  assert.equal(pass.rewarded, true, "a pass after a failed attempt still earns once");
  server.settle(USER, alarmRecital(MON_0630, MON_0634 + 120_000, { outcome: "recited_failed" }), MON_0634 + 120_000);
  assert.equal(server.insights(USER).passed, 1);
  assert.equal(server.insights(USER).attempted, 1);
});

test("energy is capped; a standard adventure spends it once", () => {
  const server = createFakeSettlement();
  const d = (n) => Date.parse(`2026-12-${String(8 + n).padStart(2, "0")}T15:00:00Z`);
  for (let n = 0; n < 4; n += 1) server.settle(USER, lesson(d(n)), d(n));
  assert.equal(server.users.get(USER).energy, ENERGY_CAP);
  const start = { ...base("adventure_step", d(3) + 1000), adventureRunId: randomUUID(), step: "start", adventureKind: "standard" };
  const started = server.settle(USER, start, d(3) + 1000);
  assert.equal(started.balances.energy, 0);
  assert.deepEqual(started.award, [{ source: "adventure_step", xp: 0, energy: -STANDARD_ADVENTURE_ENERGY_COST }]);
  const replay = server.settle(USER, start, d(3) + 2000);
  assert.equal(replay.balances.energy, 0, "a retried start doesn't charge twice");
  const again = server.settle(USER, { ...start, activitySessionId: randomUUID(), adventureRunId: randomUUID() }, d(3) + 3000);
  assert.equal(again.error, "not_eligible");
  assert.equal(started.streak.activeDaysTotal, 4, "adventures never count for the streak");
});

test("milestones are reported once, on the settlement that reached them", () => {
  const server = createFakeSettlement();
  const all = [];
  let res;
  for (let n = 0; n < 7; n += 1) {
    const at = Date.parse("2026-12-01T15:00:00Z") + n * DAY_MS;
    res = server.settle(USER, lesson(at), at);
    all.push(...res.milestones.map((m) => ({ ...m, day: n + 1 })));
  }
  assert.deepEqual(res.milestones.filter((m) => m.kind === "streak_milestone"), [{ kind: "streak_milestone", value: 7 }]);
  // 4 lessons x 30 XP = 120 XP crosses level 2 (100 XP) on day 4, and only then.
  assert.deepEqual(all.filter((m) => m.kind === "level_up"), [{ kind: "level_up", value: 2, day: 4 }]);
});

test("reward table and level curve follow the playbook's proposed values", () => {
  assert.deepEqual(BASE_REWARDS.alarm_recital, { xp: 20, energy: 20 });
  assert.deepEqual(BASE_REWARDS.lesson, { xp: 30, energy: 20 });
  assert.deepEqual(BASE_REWARDS.confession, { xp: 25, energy: 20 });
  assert.deepEqual(BASE_REWARDS.review, { xp: 15, energy: 15 });
  assert.equal(ENERGY_CAP, 60);
  for (const [level, xp] of XP_LEVEL_ANCHORS) assert.equal(xpForLevel(level), xp);
  for (let l = 2; l <= 50; l += 1) assert.ok(xpForLevel(l) > xpForLevel(l - 1), `level ${l} needs more XP`);
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(99), 1);
  assert.equal(levelForXp(100), 2);
  assert.equal(levelForXp(3200), 10);
  assert.equal(levelForXp(10_000_000), 50);
});

test("outcome and error vocabularies", () => {
  assert.ok(ALARM_QUALIFYING_OUTCOMES.every((o) => ALARM_OUTCOMES.includes(o)));
  assert.deepEqual([...ALARM_OUTCOME_PRECEDENCE].sort(), [...ALARM_OUTCOMES].sort(), "precedence ranks every outcome");
  assert.deepEqual([...RETRYABLE_ERROR_CODES], ["not_authenticated", "server_error"]);
  assert.ok(RETRYABLE_ERROR_CODES.every((c) => SETTLEMENT_ERROR_CODES.includes(c)));
  assert.ok(NOT_REWARDED_REASONS.includes("test_alarm"));
});

test("companion growth thresholds match the lamb contract", async () => {
  const { COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS, COMPANION_FUNCTIONS } = await import("./reward-settlement.ts");
  const { LAMB_GROWTH_STAGE_MIN_ACTIVE_DAYS, LAMB_GROWTH_STAGES } = await import("./lamb.ts");
  assert.deepEqual(
    [...COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS],
    LAMB_GROWTH_STAGES.map((s) => LAMB_GROWTH_STAGE_MIN_ACTIVE_DAYS[s]),
  );
  assert.deepEqual(Object.values(COMPANION_FUNCTIONS), ["set_companion_name", "get_companion"]);
});
