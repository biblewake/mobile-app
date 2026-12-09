// Tests for lib/flight/homeFlight.ts (BW-G2-06): the flight chip on Home, the
// companion's activity for it, the once-per-run landing and the request body.
import test from "node:test";
import assert from "node:assert/strict";

import { companionPersistentState } from "../companion/companionMachine.ts";
import { FLIGHT_NOT_ELIGIBLE_REASONS } from "../contracts/flight.ts";
import { SETTLEMENT_SCHEMA_VERSION } from "../contracts/reward-settlement.ts";
import {
  adventureStepRequest,
  companionActivityForChip,
  deriveFlightChip,
  homeAfterSettledStep,
  landingDue,
  rememberLanded,
  serverNowAt,
} from "./homeFlight.ts";

const run = (over = {}) => ({
  adventureRunId: "run-1",
  kind: "standard",
  flightClass: "early",
  regionKey: "ark",
  narrativeVersion: 1,
  templateId: "ark.morning-gulls",
  templateVersion: 1,
  startedAtUtc: "2026-12-09T09:00:00.000Z",
  returnsAtUtc: "2026-12-09T09:45:00.000Z",
  localDate: "2026-12-09",
  claimedAtUtc: null,
  ...over,
});
const home = (over = {}) => ({
  serverNowUtc: "2026-12-09T09:10:00.000Z",
  energy: 35,
  energyCap: 60,
  activeRun: null,
  nextStart: { ok: false, reason: "energy_low" },
  ...over,
});

test("server time is the server's now plus device time elapsed, never the device's absolute clock", () => {
  const snapshot = { home: home(), receivedAtDeviceMs: 1_000_000 };
  assert.equal(serverNowAt(snapshot, 1_000_000 + 60_000), "2026-12-09T09:11:00.000Z");
  assert.equal(serverNowAt(snapshot, 999_000), "2026-12-09T09:10:00.000Z", "never goes backwards");
});

test("a run is in flight until returnsAt by server time, then back", () => {
  const h = home({ activeRun: run() });
  assert.deepEqual(deriveFlightChip(h, "2026-12-09T09:44:59.999Z"), {
    kind: "inFlight",
    adventureRunId: "run-1",
    returnsAtUtc: "2026-12-09T09:45:00.000Z",
  });
  assert.deepEqual(deriveFlightChip(h, "2026-12-09T09:45:00.000Z"), { kind: "back", adventureRunId: "run-1" });
});

test("a device clock running ahead can't land the dove early", () => {
  const snapshot = { home: home({ activeRun: run() }), receivedAtDeviceMs: Date.parse("2030-01-01T00:00:00Z") };
  // The device thinks it is 2030, but only 5 minutes passed since the server said 09:10.
  const chip = deriveFlightChip(snapshot.home, serverNowAt(snapshot, snapshot.receivedAtDeviceMs + 5 * 60_000));
  assert.equal(chip.kind, "inFlight");
});

test("with no unclaimed run, the server's start answer picks the chip", () => {
  assert.deepEqual(deriveFlightChip(home({ nextStart: { ok: true, kind: "intro" } }), "2026-12-09T10:00:00Z"), {
    kind: "ready",
    flightKind: "intro",
  });
  assert.equal(deriveFlightChip(home({ nextStart: { ok: false, reason: "flown_today" } }), "x").kind, "flownToday");
  for (const reason of FLIGHT_NOT_ELIGIBLE_REASONS) {
    if (reason === "flown_today") continue;
    const chip = deriveFlightChip(home({ nextStart: { ok: false, reason } }), "x");
    assert.deepEqual(chip, { kind: "building", energy: 35, energyCap: 60 }, reason);
  }
  // A claimed run left in the state is ignored.
  const claimed = home({ activeRun: run({ claimedAtUtc: "2026-12-09T10:00:00Z" }), nextStart: { ok: true, kind: "standard" } });
  assert.equal(deriveFlightChip(claimed, "2026-12-09T11:00:00Z").kind, "ready");
});

test("the companion's activity matches the flight contract §5.1 and the persistent state the dove shows", () => {
  const cases = [
    [{ kind: "building", energy: 0, energyCap: 60 }, "resting", "idle"],
    [{ kind: "ready", flightKind: "standard" }, "ready", "ready"],
    [{ kind: "inFlight", adventureRunId: "r", returnsAtUtc: "t" }, "away", "away"],
    [{ kind: "back", adventureRunId: "r" }, "resting", "idle"],
    [{ kind: "flownToday", energy: 10, energyCap: 60 }, "resting", "idle"],
  ];
  for (const [chip, activity, state] of cases) {
    assert.equal(companionActivityForChip(chip), activity, chip.kind);
    assert.equal(companionPersistentState({ activity, timeOfDay: "day" }), state, chip.kind);
  }
});

test("the landing plays once per run, across restarts", () => {
  const chip = { kind: "back", adventureRunId: "run-7" };
  let stored = []; // what AsyncStorage holds
  assert.equal(landingDue(chip, stored), true);
  stored = rememberLanded(stored, "run-7");
  // "Restart": a new Home reads the stored list.
  assert.equal(landingDue(chip, [...stored]), false);
  assert.equal(landingDue({ kind: "inFlight", adventureRunId: "run-8", returnsAtUtc: "t" }, stored), false);
  // The list stays short and unique.
  for (let i = 0; i < 30; i++) stored = rememberLanded(stored, `r${i % 25}`);
  assert.equal(stored.length, 20);
  assert.equal(new Set(stored).size, stored.length);
});

const settled = (over = {}) => ({
  status: "settled",
  activitySessionId: "s",
  replayed: false,
  localDate: "2026-12-09",
  timeZone: "America/Chicago",
  rewarded: true,
  notRewardedReason: null,
  award: [],
  milestones: [],
  balances: { xpTotal: 100, level: 2, energy: 0, energyCap: 60 },
  streak: {},
  companion: { activeDaysTotal: 3, growthStage: 0 },
  settledAtUtc: "2026-12-09T10:00:00.000Z",
  ...over,
});

test("after a start settles, Home shows the run in flight from the server's own times", () => {
  const started = run({ startedAtUtc: "2026-12-09T10:00:00.000Z", returnsAtUtc: "2026-12-09T10:45:00.000Z" });
  const next = homeAfterSettledStep(home({ nextStart: { ok: true, kind: "standard" } }), settled({
    adventure: { run: started, storyMilestones: [], unlockedRegions: [] },
  }));
  assert.equal(next.energy, 0);
  assert.equal(next.serverNowUtc, "2026-12-09T10:00:00.000Z");
  assert.equal(deriveFlightChip(next, next.serverNowUtc).kind, "inFlight");
});

test("after a claim settles, the run is gone and readiness shows until Home re-reads", () => {
  const claimed = run({ claimedAtUtc: "2026-12-09T10:00:00.000Z" });
  const next = homeAfterSettledStep(home({ activeRun: run() }), settled({
    adventure: { run: claimed, storyMilestones: ["intro_claimed"], unlockedRegions: [] },
  }));
  assert.equal(next.activeRun, null);
  assert.equal(deriveFlightChip(next, next.serverNowUtc).kind, "building");
});

test("the adventure step body follows the settlement contract (no region pick, no choice in Release 1)", () => {
  const body = adventureStepRequest({
    step: "start",
    kind: "intro",
    adventureRunId: "11111111-1111-4111-8111-111111111111",
    activitySessionId: "22222222-2222-4222-8222-222222222222",
    installationId: "33333333-3333-4333-8333-333333333333",
    deviceTimeZone: "America/Chicago",
    appVersion: "3.0.0",
    nowUtc: "2026-12-09T10:00:00.000Z",
  });
  assert.equal(body.schemaVersion, SETTLEMENT_SCHEMA_VERSION);
  assert.equal(body.activityType, "adventure_step");
  assert.equal(body.step, "start");
  assert.equal(body.adventureKind, "intro");
  assert.equal(body.regionKey, null);
  assert.equal(body.choiceId, null);
  assert.equal(body.clientCreatedAtUtc, body.clientSentAtUtc);
});
