#!/usr/bin/env node
// The full loop, end to end in code (BW-G3-03):
//
//   a finished activity → the app's real settlement queue (features/settlement/queue.ts)
//   → the real settle_* SQL (migrations 012-023) → get_home_state() → Home (goal rings,
//   flight chip, next step: lib/home, lib/flight) → the companion (lib/companion's machine).
//
// Every scenario uses its own throwaway user in a throwaway Postgres (never a Supabase
// project). The server clock is pinned per call with bible_wake.test_now, the same hook the
// SQL tests use. Each device is its own queue with its own storage and network switch.
//
//   BW_PG_DOCKER=<container> node supabase/tests/loop-integration.mjs   local, through Docker
//   node supabase/tests/loop-integration.mjs                          CI ($PG* / DATABASE_URL)
//
// Load the schema first: node supabase/tests/ci/db.mjs setup (ci.yml does both).
//
// The companion step: the app has no code yet that turns a settled lesson, review, recital or
// confession into companion events (only flights and onboarding send them; see
// docs/qa/RELEASE_AUDIT_G3.md). `reactionPlan()` below is the plan the companion contract
// (§5-§6) and settlement contract ("What the client shows before settlement") describe. It
// runs through the real companion machine, so once the app has its own mapper this file can
// import it instead and the assertions stay.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { createSettlementQueue } from "../../features/settlement/queue.ts";
import { buildRequest } from "../../features/settlement/requests.ts";
import { applyCompanionEvent, initialCompanionState } from "../../lib/companion/companionMachine.ts";
import { goalRings } from "../../lib/home/goals.ts";
import { chooseNextStep, scriptureDoneToday } from "../../lib/home/nextStep.ts";
import {
  companionActivityForChip,
  deriveFlightChip,
  homeStateFromServer,
  landingDue,
  serverNowAt,
} from "../../lib/flight/homeFlight.ts";
import { psql } from "./ci/db.mjs";

const CHI = "America/Chicago";
const LONDON = "Europe/London";
const PASSAGE = "rooted-in-the-word/unit-01/jhn-3-16";
const VERSION = "rooted-in-the-word/unit-01@1";
const EMAIL_DOMAIN = "loop-integration.invalid";

const ms = (iso) => Date.parse(iso);
const iso = (t) => new Date(t).toISOString();

// ── The database ─────────────────────────────────────────────────────────────

const lit = (value) => `$bw$${value}$bw$`;

/** Calls a public RPC as `uid` (authenticated) with the server clock at `serverNowIso`. */
async function rpc(fn, uid, serverNowIso, request) {
  const claims = JSON.stringify({ sub: uid, role: "authenticated" });
  const body = JSON.stringify(request ?? null);
  if (body.includes("$bw$")) throw new Error("body contains the dollar-quote tag");
  const call = request === undefined ? `public.${fn}()` : `public.${fn}(${lit(body)}::jsonb)`;
  const out = await psql(`begin;
set local request.jwt.claims = ${lit(claims)};
set local bible_wake.test_now = ${lit(serverNowIso)};
set local role authenticated;
select ${call}::text;
commit;
`);
  return JSON.parse(out.trim());
}

/** One value from a query run as postgres. */
async function scalar(sql) {
  return (await psql(sql)).trim();
}

async function newUser(label) {
  const id = randomUUID();
  await psql(`insert into auth.users (id, aud, role, email) values ('${id}', 'authenticated', 'authenticated', '${label}-${id.slice(0, 8)}@${EMAIL_DOMAIN}');`);
  return id;
}

const occurrenceId = (alarmId, scheduledForUtc) =>
  scalar(`select private.alarm_occurrence_id('${alarmId}'::uuid, '${scheduledForUtc}'::timestamptz);`);

/** Settlement invariant 5: balances equal the ledger. */
async function ledgerMatches(uid) {
  return (
    (await scalar(`select count(*) from public.user_balances b
  where b.user_id = '${uid}'
    and b.xp_total <> coalesce((select sum(xp) from public.reward_events e where e.user_id = b.user_id), 0);`)) === "0"
  );
}

// ── The world: one shared clock, devices with their own queue ────────────────

function createWorld(startIso) {
  return { nowMs: ms(startIso) };
}

/**
 * A phone: its own durable queue (in-memory storage), network switch, time zone and companion.
 * `loseResponses` makes the next N answers vanish after the server has settled them.
 */
function createDevice(world, uid, { tz = CHI, quietCelebrations = false } = {}) {
  const device = {
    uid,
    tz,
    installationId: randomUUID(),
    online: true,
    loseResponses: 0,
    serverCalls: 0,
    stored: null,
    companion: initialCompanionState(),
    fired: [],
    quietCelebrations,
  };
  device.queue = createSettlementQueue({
    storage: {
      load: async () => device.stored,
      save: async (value) => {
        device.stored = value;
      },
    },
    transport: {
      async send(fn, request) {
        if (!device.online) throw new Error("offline");
        device.serverCalls += 1;
        const response = await rpc(fn, device.uid, iso(world.nowMs), request);
        if (device.loseResponses > 0) {
          device.loseResponses -= 1;
          throw new Error("response lost");
        }
        return response;
      },
    },
    now: () => world.nowMs,
    random: () => 0,
    baseDelayMs: 1_000,
  });
  device.build = (kind, body) =>
    buildRequest(kind, { startedAtUtc: iso(world.nowMs), completedAtUtc: iso(world.nowMs), ...body }, {
      installationId: device.installationId,
      appVersion: "2.0.0-qa",
      deviceTimeZone: device.tz,
      nowMs: world.nowMs,
    });
  /** Settles and plays the companion reaction for the outcome, as the app would. */
  device.settle = async (kind, body) => {
    const outcome = await device.queue.settle(device.build(kind, body));
    react(device, world, outcome, kind);
    return outcome;
  };
  /** Sync on reconnect / foreground; reactions arrive through the queue's listener. */
  device.queue.subscribe((event) => {
    if (event.type === "settled" && device.flushing) react(device, world, { status: "settled", ...event }, null);
  });
  device.flush = async (opts) => {
    device.flushing = true;
    try {
      await device.queue.flush(opts);
    } finally {
      device.flushing = false;
    }
  };
  return device;
}

// ── Request bodies (only what a feature passes to settle()) ──────────────────

const sid = () => randomUUID();

const recital = ({ occurrence, outcome = "recited_passed", mode = "memory" }) => ({
  activitySessionId: sid(),
  occurrence,
  mode,
  outcome,
  scripture: { passagePath: PASSAGE, contentVersionRef: VERSION, ref: { book: "JHN", chapter: 3, verse: 16 }, edition: "engwebp" },
  // Below 0.9: no mastery bonus here (021's own tests cover bonuses).
  evidence: { method: "speech", score: 0.88, passMark: 0.8, scoredOffline: false, attempts: 1, hintsUsed: 0 },
});

async function scheduledOccurrence(alarmId, scheduledForUtc, snoozeCount = 0) {
  return { occurrenceId: await occurrenceId(alarmId, scheduledForUtc), alarmId, scheduledForUtc, kind: "scheduled", snoozeCount };
}

const testOccurrence = (alarmId) => ({ occurrenceId: randomUUID(), alarmId, scheduledForUtc: null, kind: "test", snoozeCount: 0 });

const lesson = () => ({
  activitySessionId: sid(),
  passagePath: PASSAGE,
  contentVersionRef: VERSION,
  edition: "engwebp",
  completed: true,
  exercisesCompleted: 6,
  exercisesTotal: 6,
  hintsUsed: 0,
  unaidedRecallScore: 0.88,
});

const confession = () => ({
  activitySessionId: sid(),
  passagePath: PASSAGE,
  contentVersionRef: VERSION,
  locale: "en",
  mode: "read",
  completed: true,
});

const flight = (step, adventureKind, adventureRunId) => ({
  activitySessionId: sid(),
  adventureRunId,
  step,
  adventureKind,
  regionKey: null,
  choiceId: null,
});

// ── Home and the companion ───────────────────────────────────────────────────

/**
 * The companion events a settlement outcome should send (companion contract §5-§6):
 * - pending: `activity_settlement_pending`, which never moves the dove (rule 6)
 * - settled, first delivery on this device only (a second delivery never reacts again):
 *   `activity_settled_milestone` when the response reports a milestone (never for a
 *   confession, which nods), `activity_settled` when it earned or counted something, and
 *   `growth_stage_changed` with the server's stage when it reports `growth_stage_up`
 * - adventure steps: `adventure_started` for a settled start, a milestone celebration for a
 *   claim that reports a story milestone (companionStore.ts, FlightReturnScreen.tsx)
 * - a rejection, or a settlement that earned and counted nothing (a test ring, an occurrence
 *   another device already earned): no reaction
 */
export function reactionPlan(outcome, kind) {
  if (outcome.status === "pending") return [["activity_settlement_pending", undefined]];
  // firstDelivery, not `replayed`: when the first answer was lost, the replay is this device's
  // first look at the settlement and should still cheer. (Its milestones are empty on a replay,
  // so a milestone reached then is never celebrated: a gap in RELEASE_AUDIT_G3.md.)
  if (outcome.status !== "settled" || !outcome.firstDelivery) return [];
  const r = outcome.response;
  const key = { activitySessionId: r.activitySessionId };
  const type = kind ?? (r.adventure ? "adventure_step" : null);
  if (type === "adventure_step") {
    const events = [];
    if (r.adventure?.run && r.adventure.run.claimedAtUtc === null) events.push(["adventure_started", undefined]);
    if (r.adventure?.storyMilestones?.length) events.push(["activity_settled_milestone", { ...key, milestone: true }]);
    return events;
  }
  const growth = r.milestones.find((m) => m.kind === "growth_stage_up");
  const celebrate = type !== "confession" && r.milestones.some((m) => m.kind !== "growth_stage_up");
  const counted = r.rewarded || r.milestones.length > 0;
  const events = [];
  if (celebrate) events.push(["activity_settled_milestone", { ...key, milestone: true }]);
  else if (counted) events.push(["activity_settled", { ...key, milestone: false }]);
  if (growth) events.push(["growth_stage_changed", { growthStage: r.companion.growthStage }]);
  return events;
}

function react(device, world, outcome, kind) {
  for (const [event, payload] of reactionPlan(outcome, kind)) {
    const step = applyCompanionEvent(device.companion, event, payload, {
      nowMs: world.nowMs,
      quietCelebrations: device.quietCelebrations,
    });
    device.companion = step.state;
    if (step.command?.fire) device.fired.push(step.command.fire);
  }
}

/** Home as the app draws it from get_home_state(). */
async function home(device, world, { chosen = null, hasAlarm = true, localHour = 9 } = {}) {
  const state = await rpc("get_home_state", device.uid, iso(world.nowMs));
  const flightHome = homeStateFromServer(state);
  const chip = deriveFlightChip(flightHome, serverNowAt({ home: flightHome, receivedAtDeviceMs: world.nowMs }, world.nowMs));
  const rings = goalRings(state.today, chosen);
  const step = chooseNextStep({
    alarmPermissionIssue: false,
    wantsWake: true,
    wantsConfess: true,
    hasAlarm,
    scriptureDoneToday: scriptureDoneToday(state.streak),
    confessedToday: state.today?.confess ?? null,
    flight: chip.kind,
    localHour,
  });
  return { state, chip, rings, step, activity: companionActivityForChip(chip) };
}

const ring = (view, pillar) => view.rings?.find((r) => r.pillar === pillar)?.done;

// ── Scenarios ────────────────────────────────────────────────────────────────

const scenarios = [];
const scenario = (name, fn) => scenarios.push({ name, fn });

scenario("offline queue, then sync (worked example 2)", async () => {
  const world = createWorld("2026-12-08T12:34:00Z"); // Mon 06:34 Chicago
  const uid = await newUser("offline");
  const phone = createDevice(world, uid);
  phone.online = false;

  const alarm = randomUUID();
  const mon = await scheduledOccurrence(alarm, "2026-12-08T12:30:00Z");
  const queued = await phone.settle("alarm_recital", recital({ occurrence: mon }));
  assert.equal(queued.status, "pending", "offline: saved, syncing");
  assert.equal(phone.queue.pending().length, 1);
  assert.equal(phone.serverCalls, 0, "nothing reached the server");
  assert.deepEqual(phone.fired, [], "the dove never reacts to a pending settlement");
  assert.equal(phone.companion.values.activity, initialCompanionState().values.activity);

  // The app restarts while offline: the queue survives on storage.
  const stored = phone.stored;
  assert.ok(stored && JSON.parse(stored).entries.length === 1, "the request is on disk before any network call");

  world.nowMs = ms("2026-12-09T15:00:00Z"); // Tue 09:00 Chicago, back online
  phone.online = true;
  await phone.flush();
  assert.equal(phone.queue.pending().length, 0, "the queue is empty once settled");
  const view1 = await home(phone, world);
  assert.equal(view1.state.streak.current, 1);
  assert.equal(view1.state.streak.status, "at_risk", "Tuesday not done yet");
  assert.equal(view1.state.streak.lastActiveLocalDate, "2026-12-08", "credited to Monday, the day it was done");
  assert.equal(view1.state.balances.xpTotal, 20);
  assert.equal(ring(view1, "wake"), false, "today's (Tuesday's) wake ring is not lit by Monday's recital");
  assert.equal(view1.step.kind, "todayPassage", "Home points to today's Scripture");
  assert.deepEqual(phone.fired, ["cheer"], "one cheer once it settled");

  world.nowMs = ms("2026-12-09T15:05:00Z");
  const tue = await scheduledOccurrence(alarm, "2026-12-09T12:30:00Z");
  // Tuesday's recital is 2h35 after its alarm: inside the 4 h window.
  const second = await phone.settle("alarm_recital", recital({ occurrence: tue }));
  assert.equal(second.status, "settled");
  assert.equal(second.response.rewarded, true, "the daily cap counts per attributed day");
  const view2 = await home(phone, world);
  assert.equal(view2.state.streak.current, 2);
  assert.equal(view2.state.streak.status, "active_today");
  assert.equal(view2.state.balances.xpTotal, 40);
  assert.equal(ring(view2, "wake"), true);
  assert.equal(ring(view2, "memorize"), false);
  assert.equal(view2.step.kind, "confessToday");
  assert.deepEqual(phone.fired, ["cheer", "cheer"]);
  assert.ok(await ledgerMatches(uid), "balances equal the ledger");
});

scenario("the same request retried twice: paid once", async () => {
  const world = createWorld("2026-12-08T12:34:00Z");
  const uid = await newUser("retry");
  const phone = createDevice(world, uid);
  const occurrence = await scheduledOccurrence(randomUUID(), "2026-12-08T12:30:00Z");
  const body = recital({ occurrence });

  phone.loseResponses = 2; // the server settles, the answer is lost, twice
  const sentBody = phone.build("alarm_recital", body); // the body stored on disk, resent unchanged
  const first = await phone.queue.settle(sentBody);
  react(phone, world, first, "alarm_recital");
  assert.equal(first.status, "pending");
  world.nowMs += 31_000;
  await phone.flush();
  assert.equal(phone.queue.pending().length, 1, "still pending after the second lost answer");
  world.nowMs += 60_000;
  await phone.flush();
  assert.equal(phone.queue.pending().length, 0);
  assert.equal(phone.serverCalls, 3, "three sends of one body");

  const sent = JSON.parse(phone.stored);
  assert.equal(sent.entries.length, 0);
  const view = await home(phone, world);
  assert.equal(view.state.balances.xpTotal, 20, "paid once");
  assert.equal(view.state.balances.energy, 20);
  assert.equal(view.state.streak.current, 1);
  assert.equal(
    await scalar(`select count(*) from public.reward_events where user_id = '${uid}';`),
    "1",
    "one ledger line",
  );
  assert.equal(
    await scalar(`select count(*) from public.activity_settlements where user_id = '${uid}';`),
    "1",
    "one settlement row",
  );
  assert.deepEqual(phone.fired, ["cheer"], "the dove cheers once, on the first answer that arrived");

  // The same activity settled again later (a second tap, a re-render): a replay, no reaction.
  const again = await phone.queue.settle(sentBody);
  assert.equal(again.status, "settled");
  assert.equal(again.response.replayed, true);
  assert.equal(again.firstDelivery, false, "already delivered on this device");
  assert.deepEqual(again.response.award, [{ source: "alarm_recital", xp: 20, energy: 20 }], "the original award");
  assert.deepEqual(again.response.milestones, [], "a replay reports no milestones");
  react(phone, world, again, "alarm_recital");
  assert.deepEqual(phone.fired, ["cheer"]);

  // Two taps at once share one attempt.
  const lessonBody = lesson();
  const before = phone.serverCalls;
  const [a, b] = await Promise.all([
    phone.queue.settle(phone.build("lesson", lessonBody)),
    phone.queue.settle(phone.build("lesson", lessonBody)),
  ]);
  assert.equal(phone.serverCalls - before, 1, "one request for two taps");
  assert.equal(a.response.activitySessionId, b.response.activitySessionId);

  // A changed body under the same session id is refused and pays nothing.
  const tampered = phone.build("alarm_recital", { ...body, evidence: { ...body.evidence, hintsUsed: 2 } });
  const conflict = await phone.queue.settle(tampered);
  assert.equal(conflict.status, "rejected");
  assert.equal(conflict.response.error, "session_conflict");
  const after = await home(phone, world);
  assert.equal(after.state.balances.xpTotal, 50, "20 recital + 30 lesson, nothing for the conflict");
  assert.ok(await ledgerMatches(uid));
});

scenario("a time-zone change (worked example 3)", async () => {
  const world = createWorld("2026-12-08T12:34:00Z"); // Mon 06:34 Chicago
  const uid = await newUser("timezone");
  const phone = createDevice(world, uid, { tz: CHI });

  const mon = await scheduledOccurrence(randomUUID(), "2026-12-08T12:30:00Z");
  const r1 = await phone.settle("alarm_recital", recital({ occurrence: mon }));
  assert.equal(r1.response.localDate, "2026-12-08");

  // Monday evening in Chicago (20:00 = Tue 02:00Z), offline: a confession waits in the queue.
  world.nowMs = ms("2026-12-09T02:00:00Z");
  phone.online = false;
  const pendingConfession = await phone.settle("confession", confession());
  assert.equal(pendingConfession.status, "pending");

  // Overnight flight; Tue 07:15 London (UTC+0). The phone now reports London.
  world.nowMs = ms("2026-12-09T07:15:00Z");
  phone.tz = LONDON;
  phone.online = true;
  const r2 = await phone.settle("lesson", lesson());
  assert.equal(r2.status, "settled");
  assert.equal(r2.response.localDate, "2026-12-09");
  assert.equal(r2.response.timeZone, LONDON);
  assert.equal(r2.response.streak.current, 2);
  assert.equal(await scalar(`select time_zone from public.users where id = '${uid}';`), LONDON);

  // The Monday confession syncs after: credited to Monday in Chicago, the stored zone stays London.
  world.nowMs = ms("2026-12-09T07:20:00Z");
  await phone.flush();
  assert.equal(phone.queue.pending().length, 0);
  const row = await scalar(
    `select local_date || '|' || time_zone from public.activity_settlements where activity_session_id = '${pendingConfession.activitySessionId}';`,
  );
  assert.equal(row, `2026-12-08|${CHI}`, "credited to the day it was done, in the zone it was done");
  assert.equal(await scalar(`select time_zone from public.users where id = '${uid}';`), LONDON, "the zone follows the latest completion");

  const view = await home(phone, world);
  assert.equal(view.state.streak.asOfLocalDate, "2026-12-09", "Home's day is London's day");
  assert.equal(view.state.streak.current, 2);
  assert.equal(view.state.today.localDate, "2026-12-09");
  assert.equal(ring(view, "memorize"), true, "the London lesson lights today");
  assert.equal(ring(view, "confess"), false, "Monday's confession doesn't light Tuesday");
  assert.equal(ring(view, "wake"), false);
  assert.equal(view.state.balances.xpTotal, 20 + 30 + 25, "recital + lesson + confession, each once");
  assert.deepEqual(phone.fired, ["cheer", "cheer", "cheer"]);
  assert.ok(await ledgerMatches(uid));
});

scenario("a test ring is never rewarded", async () => {
  const world = createWorld("2026-12-08T12:34:00Z");
  const uid = await newUser("testring");
  const phone = createDevice(world, uid);

  const ring1 = await phone.settle("alarm_recital", recital({ occurrence: testOccurrence(randomUUID()) }));
  assert.equal(ring1.status, "settled");
  assert.equal(ring1.response.rewarded, false);
  assert.equal(ring1.response.notRewardedReason, "test_alarm");
  assert.deepEqual(ring1.response.award, []);
  assert.deepEqual(ring1.response.milestones, []);
  assert.equal(ring1.response.streak.current, 0, "no streak");
  assert.equal(ring1.response.companion.activeDaysTotal, 0, "no growth");
  assert.equal(
    await scalar(`select count(*) from public.alarm_occurrences where user_id = '${uid}';`),
    "0",
    "never in Insights",
  );

  const view = await home(phone, world);
  assert.equal(view.state.balances.xpTotal, 0);
  assert.equal(view.state.balances.energy, 0);
  assert.equal(ring(view, "wake"), false, "a test ring never lights the wake ring");
  assert.equal(view.step.kind, "todayPassage");
  assert.deepEqual(phone.fired, [], "no cheer for a test ring");

  // A declared test ring, and a second one: still nothing.
  await phone.settle("alarm_recital", recital({ occurrence: testOccurrence(randomUUID()), mode: "declare", outcome: "declared" }));
  const after = await home(phone, world);
  assert.equal(after.state.balances.xpTotal, 0);
  assert.equal(after.state.streak.current, 0);
  assert.deepEqual(phone.fired, []);
  assert.ok(await ledgerMatches(uid));
});

scenario("one occurrence settled from two devices: paid once", async () => {
  const world = createWorld("2026-12-08T12:34:00Z");
  const uid = await newUser("twodevices");
  const phone = createDevice(world, uid);
  const tablet = createDevice(world, uid);
  const occurrence = await scheduledOccurrence(randomUUID(), "2026-12-08T12:30:00Z");

  // Both pass the same alarm at the same moment (two connections, really concurrent).
  const [a, b] = await Promise.all([
    phone.settle("alarm_recital", recital({ occurrence })),
    tablet.settle("alarm_recital", recital({ occurrence })),
  ]);
  assert.equal(a.status, "settled");
  assert.equal(b.status, "settled");
  const rewarded = [a, b].filter((o) => o.response.rewarded);
  const other = [a, b].find((o) => !o.response.rewarded);
  assert.equal(rewarded.length, 1, "exactly one device earns it");
  assert.equal(other.response.notRewardedReason, "already_rewarded_occurrence");
  assert.equal(
    await scalar(`select count(*) || '|' || bool_and(rewarded) from public.alarm_occurrences where user_id = '${uid}';`),
    "1|true",
    "one occurrence row, rewarded",
  );
  assert.equal([...phone.fired, ...tablet.fired].length, 1, "one cheer across both devices");

  // A failed attempt from a third session before a pass: the occurrence keeps the best outcome.
  const occ2 = await scheduledOccurrence(randomUUID(), "2026-12-09T12:30:00Z");
  world.nowMs = ms("2026-12-09T12:33:00Z");
  const failed = await tablet.settle("alarm_recital", recital({ occurrence: occ2, outcome: "recited_failed" }));
  assert.equal(failed.response.rewarded, false);
  assert.equal(failed.response.notRewardedReason, "outcome_not_qualifying");
  world.nowMs = ms("2026-12-09T12:36:00Z");
  const passed = await phone.settle("alarm_recital", recital({ occurrence: occ2 }));
  assert.equal(passed.response.rewarded, true, "a pass after a failure earns once");
  assert.equal(
    await scalar(`select outcome from public.alarm_occurrences where occurrence_id = '${occ2.occurrenceId}';`),
    "recited_passed",
  );

  const view = await home(phone, world);
  assert.equal(view.state.balances.xpTotal, 40);
  assert.equal(view.state.streak.current, 2);
  const tabletView = await home(tablet, world);
  assert.deepEqual(tabletView.state.balances, view.state.balances, "both devices show the server's numbers");
  assert.ok(await ledgerMatches(uid));
});

scenario("a flight claimed late", async () => {
  const world = createWorld("2026-12-01T16:00:00Z");
  const uid = await newUser("lateclaim");
  const phone = createDevice(world, uid);

  // The intro: free, immediate return.
  const fresh = await home(phone, world);
  assert.deepEqual(fresh.chip, { kind: "ready", flightKind: "intro" });
  const introRun = randomUUID();
  const start = await phone.settle("adventure_step", flight("start", "intro", introRun));
  assert.equal(start.status, "settled");
  world.nowMs += 10_000;
  const claim = await phone.settle("adventure_step", flight("claim", "intro", introRun));
  assert.deepEqual(claim.response.adventure.storyMilestones, ["intro_claimed"]);
  assert.deepEqual(phone.fired, ["takeOff", "celebrate"]);

  // 2 December (Chicago): a lesson, a confession and a recital fill the bar (60).
  world.nowMs = ms("2026-12-02T15:00:00Z");
  await phone.settle("lesson", lesson());
  await phone.settle("confession", confession());
  const occ = await scheduledOccurrence(randomUUID(), "2026-12-02T14:30:00Z");
  await phone.settle("alarm_recital", recital({ occurrence: occ }));
  const full = await home(phone, world);
  assert.equal(full.state.balances.energy, 60);
  assert.deepEqual(full.chip, { kind: "ready", flightKind: "standard" });
  assert.equal(full.step.kind, "flightReady", "Scripture done: the flight is next");

  world.nowMs = ms("2026-12-02T16:00:00Z");
  const runId = randomUUID();
  const std = await phone.settle("adventure_step", flight("start", "standard", runId));
  assert.equal(std.status, "settled");
  const returnsAt = std.response.adventure.run.returnsAtUtc;
  assert.ok(ms(returnsAt) > world.nowMs, "the dove is away for a while");
  const away = await home(phone, world);
  assert.equal(away.chip.kind, "inFlight");
  assert.equal(away.activity, "away");
  assert.equal(away.state.balances.energy, 0, "the start spent the bar");

  // A claim before the server says the dove is back is refused, whatever the device thinks.
  world.nowMs = ms(returnsAt) - 60_000;
  const early = await phone.settle("adventure_step", flight("claim", "standard", runId));
  assert.equal(early.status, "rejected");
  assert.equal(early.response.notEligibleReason, "not_returned_yet");

  // Three days later, no Scripture since: Home shows the dove back, the landing plays once.
  world.nowMs = ms("2026-12-05T18:00:00Z");
  const back = await home(phone, world);
  assert.equal(back.chip.kind, "back");
  assert.equal(landingDue(back.chip, []), true);
  assert.equal(landingDue(back.chip, [runId]), false, "once per run");
  assert.equal(back.step.kind, "todayPassage", "today's Scripture still comes before the flight");
  assert.deepEqual(back.state.nextStart, { ok: false, reason: "active_flight" });
  assert.equal(back.state.streak.status, "broken", "the streak broke");

  const late = await phone.settle("adventure_step", flight("claim", "standard", runId));
  assert.equal(late.status, "settled", "a claim never expires");
  assert.ok(late.response.adventure.run.claimedAtUtc, "claimed");
  assert.ok(late.response.adventure.run.rewardItemId, "with its keepsake");
  assert.deepEqual(late.response.award.filter((l) => l.xp !== 0 || l.energy !== 0), [], "no XP or energy for a claim");
  const after = await home(phone, world);
  assert.equal(after.state.streak.current, 0, "a claim never counts for the streak");
  assert.equal(after.state.activeRun, null);
  assert.equal(after.chip.kind, "building", "energy is empty: build readiness again");
  assert.equal(after.state.story.completedStandardFlights, 1);
  assert.equal(ring(after, "wake"), false, "a claim lights no goal ring");

  // The same claim again (another device, a second tap): refused, nothing changes.
  const tablet = createDevice(world, uid);
  const twice = await tablet.settle("adventure_step", flight("claim", "standard", runId));
  assert.equal(twice.status, "rejected");
  assert.equal(twice.response.notEligibleReason, "already_claimed");
  assert.deepEqual(tablet.fired, []);
});

scenario("a duplicate milestone is reported once", async () => {
  const world = createWorld("2026-12-01T15:00:00Z");
  const uid = await newUser("milestone");
  const phone = createDevice(world, uid);
  const tablet = createDevice(world, uid);

  // Seven Scripture-active days in a row: day 7 reaches the 7-day streak and growth stage 1.
  let day7 = null;
  let day7Body = null;
  let day7Request = null;
  const celebrations = () => [...phone.fired, ...tablet.fired].filter((f) => f === "celebrate").length;
  let expectedCelebrations = 0; // level_up milestones (100 XP on day 4) celebrate too
  for (let d = 1; d <= 7; d += 1) {
    world.nowMs = ms(`2026-12-0${d}T15:00:00Z`);
    day7Body = lesson();
    day7Request = phone.build("lesson", day7Body);
    day7 = await phone.queue.settle(day7Request);
    react(phone, world, day7, "lesson");
    if (day7.response.milestones.some((m) => m.kind !== "growth_stage_up")) expectedCelebrations += 1;
    if (d < 7) assert.ok(!day7.response.milestones.some((m) => m.kind === "streak_milestone"), `no streak milestone on day ${d}`);
  }
  assert.equal(day7.status, "settled");
  const kinds = day7.response.milestones.map((m) => `${m.kind}:${m.value}`).sort();
  assert.ok(kinds.includes("streak_milestone:7"), `streak milestone on day 7 (${kinds})`);
  assert.ok(kinds.includes("growth_stage_up:1"), `growth stage 1 on day 7 (${kinds})`);
  assert.equal(day7.response.companion.growthStage, 1);
  assert.equal(phone.companion.values.growthStage, 1, "the dove grows from the server's stage");
  assert.equal(celebrations(), expectedCelebrations);
  assert.equal(phone.fired.filter((f) => f === "grow").length, 1);
  const firedBeforeReplays = phone.fired.length + tablet.fired.length;

  // The same day-7 lesson replayed (lost answer, a second device): no milestone again.
  const replay = await tablet.queue.settle(tablet.build("lesson", { ...day7Body }));
  assert.equal(replay.status, "rejected", "another installation's body differs: session_conflict");
  assert.equal(replay.response.error, "session_conflict");
  const sameDevice = await phone.queue.settle(day7Request);
  assert.equal(sameDevice.response.replayed, true);
  assert.deepEqual(sameDevice.response.milestones, []);
  react(phone, world, sameDevice, "lesson");
  assert.equal(phone.fired.length + tablet.fired.length, firedBeforeReplays, "replays never react");

  // A second activity on day 7, and an eighth day: the 7-day milestone and stage 1 never repeat.
  world.nowMs = ms("2026-12-07T16:00:00Z");
  const conf = await tablet.settle("confession", confession());
  assert.deepEqual(conf.response.milestones.filter((m) => m.kind !== "level_up"), []);
  world.nowMs = ms("2026-12-08T15:00:00Z");
  const day8 = await phone.settle("lesson", lesson());
  assert.deepEqual(
    day8.response.milestones.filter((m) => m.kind === "streak_milestone" || m.kind === "growth_stage_up"),
    [],
  );
  assert.equal(phone.fired.filter((f) => f === "grow").length, 1, "grew once");
  if (day8.response.milestones.length > 0) expectedCelebrations += 1;
  assert.equal(celebrations(), expectedCelebrations, "a confession nods, never celebrates");

  // The intro's story milestone, claimed from two devices: one claim, one milestone.
  world.nowMs = ms("2026-12-08T16:00:00Z");
  const run = randomUUID();
  await phone.settle("adventure_step", flight("start", "intro", run));
  world.nowMs += 5_000;
  const [c1, c2] = await Promise.all([
    phone.settle("adventure_step", flight("claim", "intro", run)),
    tablet.settle("adventure_step", flight("claim", "intro", run)),
  ]);
  const claimed = [c1, c2].filter((c) => c.status === "settled");
  const refused = [c1, c2].filter((c) => c.status === "rejected");
  assert.equal(claimed.length, 1, "one claim settles");
  assert.equal(refused[0]?.response.notEligibleReason, "already_claimed");
  assert.deepEqual(claimed[0].response.adventure.storyMilestones, ["intro_claimed"]);
  const again = await tablet.settle("adventure_step", flight("start", "intro", randomUUID()));
  assert.equal(again.status, "rejected");
  assert.equal(again.response.notEligibleReason, "intro_already_claimed");
  const view = await home(phone, world);
  assert.deepEqual(view.state.story.claimedMilestones, ["intro_claimed"]);
  assert.equal(
    await scalar(`select count(*) from public.story_milestones where user_id = '${uid}';`),
    "1",
  );
  assert.ok(await ledgerMatches(uid));
});

scenario("a lost answer on a milestone day (records today's behaviour: a known gap)", async () => {
  // Settlement contract rule 2: a replay returns "no milestones". When the first answer was
  // lost, the device's first look at the settlement is that replay, so the 7-day streak and
  // the growth stage are never celebrated (the stage still shows: the response carries
  // companion.growthStage). Reported to A0 in RELEASE_AUDIT_G3.md; when it is fixed, this
  // scenario should expect the celebration instead.
  const world = createWorld("2026-12-01T15:00:00Z");
  const uid = await newUser("lostmilestone");
  const phone = createDevice(world, uid);
  for (let d = 1; d <= 6; d += 1) {
    world.nowMs = ms(`2026-12-0${d}T15:00:00Z`);
    await phone.settle("lesson", lesson());
  }
  const before = phone.fired.length;
  world.nowMs = ms("2026-12-07T15:00:00Z");
  phone.loseResponses = 1;
  const lost = await phone.settle("lesson", lesson());
  assert.equal(lost.status, "pending");
  world.nowMs += 30_000;
  await phone.flush();
  const view = await home(phone, world);
  assert.equal(view.state.streak.current, 7, "the server reached 7");
  assert.equal(view.state.streak.longest, 7);
  const settledRow = await scalar(
    `select response -> 'milestones' from public.activity_settlements where activity_session_id = '${lost.activitySessionId}';`,
  );
  assert.ok(settledRow.includes("streak_milestone"), "the server stored the milestone");
  assert.deepEqual(phone.fired.slice(before), ["cheer"], "today: a plain cheer, no celebrate, no grow");
});

// ── Runner ───────────────────────────────────────────────────────────────────

async function cleanUp() {
  await psql(`delete from auth.users where email like '%@${EMAIL_DOMAIN}';`).catch(() => undefined);
}

async function main() {
  await cleanUp();
  let failed = 0;
  for (const { name, fn } of scenarios) {
    try {
      await fn();
      console.log(`ok   ${name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL ${name}\n${error.stack ?? error.message}`);
    }
  }
  await cleanUp();
  console.log(`loop integration: ${scenarios.length - failed}/${scenarios.length} scenarios pass`);
  if (failed) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exit(1);
  });
}
