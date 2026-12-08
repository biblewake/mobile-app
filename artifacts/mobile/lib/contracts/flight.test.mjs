// Flight and story contract tests (BW-G1-07), plus the asset registry and the
// Release 1 story fixture.
//
// The contract (lib/contracts/flight.ts) holds the rules as data and pure
// functions. This file adds a small in-memory model of the flight part of
// settle_adventure_step built on those rules, and checks that:
//   - story milestones can never be claimed twice (replays, second claims,
//     two devices, the intro flown again),
//   - a late or offline claim works, whenever it arrives,
//   - missed days resume the story where it stopped, with nothing lost,
//   - one active flight, one standard flight per local day, an intro with no wait,
//   - the reserved template survives retirement,
//   - the olive leaf arrives deterministically, unlocked by milestones, not dates,
//   - the asset registry and the fixture agree with the companion and flight contracts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import {
  EARLY_FLIGHTS_BEFORE_STANDARD,
  EDITORIAL_STATUSES,
  FLIGHT_CLASSES,
  FLIGHT_CLASS_DURATION_MINUTES,
  FLIGHT_NOT_ELIGIBLE_REASONS,
  FLIGHT_STATES,
  KEEPSAKE_ID_PATTERN,
  MILESTONES,
  PERSONALITY_TRAITS,
  REGIONS,
  REGION_KEYS,
  RELEASE_1_STORY_RELEASES,
  REPEAT_POLICIES,
  STANDARD_FLIGHT_ENERGY_COST,
  STORY_MILESTONES,
  STORY_TEMPLATE_ID_PATTERN,
  STORY_TEMPLATE_KINDS,
  TRAIT_DELTA_MAX,
  FLIGHT_KIND_RELEASE,
  decideStart,
  milestoneDue,
  storyTemplateFitsRelease,
  runState,
  traitDeltasValid,
  unlockedRegions,
} from "./flight.ts";
import { ASSET_ID_PATTERN, ASSET_REGISTRY, COMPANION_RIG_ASSET_ID, SCENE_LAYERS } from "./assets.ts";
import { COMPANION_ASSET, COMPANION_PERSISTENT_STATES, COMPANION_RIVE } from "./companion.ts";
import { ENERGY_CAP, STANDARD_ADVENTURE_ENERGY_COST, SETTLEMENT_FUNCTIONS } from "./reward-settlement.ts";
import { lightColors } from "./tokens.ts";

const FIXTURE = JSON.parse(readFileSync(new URL("../../fixtures/story/release-1-ark.json", import.meta.url), "utf8"));
const ALL_RELEASES = ["R1", "P1"];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const T0 = Date.parse("2026-12-08T13:00:00.000Z"); // 07:00 in Chicago

// ── Story catalogue for the model ────────────────────────────────────────────

function template(templateId, overrides = {}) {
  const [regionKey] = templateId.split(".");
  return {
    templateId,
    version: 1,
    regionKey,
    narrativeVersion: 1,
    kind: "repeatable",
    release: REGIONS[regionKey].release,
    milestone: null,
    minGrowthStage: 0,
    prerequisiteMilestones: [],
    textKeys: { title: `story.${templateId}.title`, story: `story.${templateId}.story` },
    artAssetId: REGIONS[regionKey].sceneAssetId,
    choices: [],
    rewardItemId: "keepsake.feather",
    scriptureLink: null,
    editorialStatus: "published",
    enabled: true,
    repeatPolicy: "after_exhaustion",
    ...overrides,
  };
}

/** The fixture's templates, as if the founder had reviewed and published them. */
const published = (t) => ({ ...t, editorialStatus: "published" });
const introTemplate = published(FIXTURE.templates[0]);
const milestoneTemplate = (m) =>
  template(MILESTONES[m].templateId, {
    kind: "milestone",
    release: MILESTONES[m].release,
    milestone: m,
    repeatPolicy: "once",
    prerequisiteMilestones: MILESTONES[m].requires.milestones,
  });

/** Release 1 (D-019): the intro plus the fixture's placeholder Ark stories. */
const R1_CATALOGUE = FIXTURE.templates.map(published);
const ARK_STORIES = R1_CATALOGUE.filter((t) => t.kind === "repeatable").map((t) => t.templateId).sort();
/** P1: adds the milestone stories and the shore. */
const P1_CATALOGUE = [
  ...R1_CATALOGUE,
  milestoneTemplate("olive_leaf_found"),
  milestoneTemplate("land_discovered"),
  milestoneTemplate("nest_established"),
  template("first_shore.tide-pool", { prerequisiteMilestones: ["land_discovered"] }),
  template("first_shore.shell-on-the-sand", { prerequisiteMilestones: ["land_discovered"] }),
];

// ── In-memory model of settle_adventure_step (flight part) ───────────────────

function localDate(ms, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

function bodyHash(req) {
  const { clientSentAtUtc, ...rest } = req;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
}

function createServer({ catalogue, releases }) {
  const users = new Map();
  const user = (id) => {
    if (!users.has(id)) users.set(id, { energy: 0, runs: new Map(), milestones: new Map(), settlements: new Map(), growthStage: 0 });
    return users.get(id);
  };
  const progressOf = (u) => {
    const claimed = [...u.runs.values()].filter((r) => r.claimedAtUtc && r.kind === "standard");
    const distinct = {};
    for (const key of REGION_KEYS) distinct[key] = new Set(claimed.filter((r) => r.regionKey === key).map((r) => r.templateId)).size;
    return {
      claimedMilestones: [...u.milestones.keys()],
      completedStandardFlights: claimed.length,
      distinctDiscoveries: distinct,
      growthStage: u.growthStage,
    };
  };
  const history = (u) => {
    const h = {};
    for (const r of u.runs.values()) {
      const prev = h[r.templateId];
      h[r.templateId] = { count: (prev?.count ?? 0) + 1, lastStartedAtUtc: r.startedAtUtc };
    }
    return h;
  };
  const reject = (req, reason) => ({
    status: "rejected",
    activitySessionId: req.activitySessionId,
    error: "not_eligible",
    retryable: false,
    notEligibleReason: reason,
  });

  return {
    users,
    progress: (id) => progressOf(user(id)),
    /** Stand-in for settled Scripture activities: energy is earned elsewhere and capped. */
    earnEnergy(id, amount) {
      const u = user(id);
      u.energy = Math.min(ENERGY_CAP, u.energy + amount);
    },
    energy: (id) => user(id).energy,
    run: (id, runId) => user(id).runs.get(runId),
    settle(id, req, nowMs) {
      const u = user(id);
      const hash = bodyHash(req);
      const stored = u.settlements.get(req.activitySessionId);
      if (stored) {
        if (stored.hash !== hash) return { status: "rejected", activitySessionId: req.activitySessionId, error: "session_conflict", retryable: false };
        const run = u.runs.get(stored.response.adventure.run.adventureRunId);
        return {
          ...stored.response,
          replayed: true,
          milestones: [],
          balances: { ...stored.response.balances, energy: u.energy },
          adventure: { run: { ...run }, storyMilestones: [], unlockedRegions: [] },
        };
      }
      const nowIso = new Date(nowMs).toISOString();
      const day = localDate(nowMs, req.deviceTimeZone);
      let response;
      if (req.step === "start") {
        if (u.runs.has(req.adventureRunId)) return reject(req, "active_flight");
        const progress = progressOf(u);
        const decision = decideStart({
          kind: req.adventureKind,
          requestedRegion: req.regionKey ?? null,
          progress,
          energy: u.energy,
          hasActiveRun: [...u.runs.values()].some((r) => r.claimedAtUtc === null),
          standardFlightsStartedToday: [...u.runs.values()].filter((r) => r.kind === "standard" && r.localDate === day).length,
          templates: catalogue,
          history: history(u),
          releases,
        });
        if (!decision.ok) return reject(req, decision.reason);
        u.energy -= decision.energyCost;
        const minutes = FLIGHT_CLASS_DURATION_MINUTES[decision.flightClass].default;
        const run = {
          adventureRunId: req.adventureRunId,
          kind: req.adventureKind,
          flightClass: decision.flightClass,
          regionKey: decision.regionKey,
          narrativeVersion: REGIONS[decision.regionKey].narrativeVersion,
          templateId: decision.template.templateId,
          templateVersion: decision.template.version,
          reserved: decision.template, // the reserved version travels with the run
          startedAtUtc: nowIso, // server clock, never the device's
          returnsAtUtc: new Date(nowMs + minutes * MINUTE).toISOString(),
          localDate: day,
          startSessionId: req.activitySessionId,
          claimedAtUtc: null,
          claimSessionId: null,
          choiceId: null,
          rewardItemId: null,
          milestone: decision.template.milestone,
        };
        u.runs.set(run.adventureRunId, run);
        response = { award: [{ source: "adventure_step", xp: 0, energy: -decision.energyCost }], milestones: [], run, storyMilestones: [], unlockedRegions: [] };
      } else {
        const run = u.runs.get(req.adventureRunId);
        if (!run) return reject(req, "unknown_run");
        if (run.claimedAtUtc !== null) return reject(req, "already_claimed");
        if (runState(run, nowIso) !== "ready") return reject(req, "not_returned_yet");
        const choice = req.choiceId ? run.reserved.choices.find((c) => c.choiceId === req.choiceId) : null;
        if (req.choiceId && !choice) return reject(req, "invalid_choice");
        run.claimedAtUtc = nowIso;
        run.claimSessionId = req.activitySessionId;
        run.choiceId = choice?.choiceId ?? null;
        run.rewardItemId = choice?.rewardItemId ?? run.reserved.rewardItemId;
        const storyMilestones = [];
        const unlocked = [];
        // Unique per user and milestone: insert ... on conflict do nothing.
        if (run.milestone && !u.milestones.has(run.milestone)) {
          u.milestones.set(run.milestone, { runId: run.adventureRunId, claimSessionId: req.activitySessionId, narrativeVersion: run.narrativeVersion });
          storyMilestones.push(run.milestone);
          if (MILESTONES[run.milestone].unlocksRegion) unlocked.push(MILESTONES[run.milestone].unlocksRegion);
        }
        response = {
          award: [],
          milestones: storyMilestones.map((m) => ({ kind: "story_milestone", value: m })),
          run,
          storyMilestones,
          unlockedRegions: unlocked,
        };
      }
      const settled = {
        status: "settled",
        activitySessionId: req.activitySessionId,
        replayed: false,
        localDate: day,
        rewarded: false,
        award: response.award,
        milestones: response.milestones,
        balances: { energy: u.energy, energyCap: ENERGY_CAP },
        adventure: { run: { ...response.run }, storyMilestones: response.storyMilestones, unlockedRegions: response.unlockedRegions },
      };
      u.settlements.set(req.activitySessionId, { hash, response: settled });
      return settled;
    },
  };
}

const USER = "u1";
function step(stepName, kind, runId, nowMs, extra = {}) {
  return {
    schemaVersion: "1.1.0",
    activityType: "adventure_step",
    activitySessionId: randomUUID(),
    installationId: "c41e0000-2222-4a5b-8c6d-000000000002",
    startedAtUtc: new Date(nowMs).toISOString(),
    completedAtUtc: new Date(nowMs).toISOString(),
    deviceTimeZone: "America/Chicago",
    clientCreatedAtUtc: new Date(nowMs).toISOString(),
    clientSentAtUtc: new Date(nowMs).toISOString(),
    appVersion: "2.0.0",
    adventureRunId: runId,
    step: stepName,
    adventureKind: kind,
    ...extra,
  };
}

/** Intro flight: start and claim straight away (no wait). */
function flyIntro(server, nowMs) {
  const runId = randomUUID();
  const start = server.settle(USER, step("start", "intro", runId, nowMs), nowMs);
  assert.equal(start.status, "settled", JSON.stringify(start));
  const claim = server.settle(USER, step("claim", "intro", runId, nowMs), nowMs);
  assert.equal(claim.status, "settled", JSON.stringify(claim));
  return { runId, start, claim };
}

/** One standard flight: earn energy, start, claim once it is back. */
function flyStandard(server, startMs, extra = {}) {
  server.earnEnergy(USER, STANDARD_FLIGHT_ENERGY_COST);
  const runId = randomUUID();
  const start = server.settle(USER, step("start", "standard", runId, startMs, extra), startMs);
  assert.equal(start.status, "settled", JSON.stringify(start));
  const back = Date.parse(start.adventure.run.returnsAtUtc);
  const claim = server.settle(USER, step("claim", "standard", runId, back), back);
  assert.equal(claim.status, "settled", JSON.stringify(claim));
  return { runId, start, claim };
}

// ── Data integrity ───────────────────────────────────────────────────────────

test("regions, milestones and flight vocabularies are consistent", () => {
  assert.deepEqual([...REGION_KEYS], ["ark", "first_shore", "olive_grove"]);
  assert.deepEqual([...STORY_MILESTONES], ["intro_claimed", "olive_leaf_found", "land_discovered", "nest_established"]);
  assert.deepEqual([...FLIGHT_STATES], ["available", "in_progress", "ready", "completed"]);
  assert.equal(REGIONS.ark.release, "R1");
  assert.equal(REGIONS.ark.unlockedBy, null);
  for (const key of REGION_KEYS) {
    const r = REGIONS[key];
    assert.ok(Number.isInteger(r.narrativeVersion) && r.narrativeVersion >= 1, key);
    if (r.unlockedBy) assert.equal(MILESTONES[r.unlockedBy].unlocksRegion, key, `${key} is unlocked by the milestone that says so`);
  }
  STORY_MILESTONES.forEach((m, i) => {
    const spec = MILESTONES[m];
    assert.match(spec.templateId, STORY_TEMPLATE_ID_PATTERN, m);
    assert.ok(spec.templateId.startsWith(`${spec.regionKey}.`), `${m} plays in its region`);
    // Prerequisites only point backwards in story order.
    for (const p of spec.requires.milestones) assert.ok(STORY_MILESTONES.indexOf(p) < i, `${m} requires ${p}`);
  });
  assert.equal(MILESTONES.intro_claimed.flightKind, "intro");
  assert.equal(MILESTONES.intro_claimed.release, "R1");
  for (const m of ["olive_leaf_found", "land_discovered", "nest_established"]) assert.equal(MILESTONES[m].release, "P1", m);
  // D-019: daily standard flights from the Ark ship in Release 1.
  assert.deepEqual(FLIGHT_KIND_RELEASE, { intro: "R1", standard: "R1" });
  assert.equal(FLIGHT_CLASS_DURATION_MINUTES.early.release, "R1");
  assert.equal(FLIGHT_CLASS_DURATION_MINUTES.standard.release, "R1");
  // The flight contract and the settlement contract agree on the rules they share.
  assert.equal(STANDARD_FLIGHT_ENERGY_COST, STANDARD_ADVENTURE_ENERGY_COST);
  assert.equal(SETTLEMENT_FUNCTIONS.adventure_step, "settle_adventure_step");
  assert.ok(FLIGHT_NOT_ELIGIBLE_REASONS.length === new Set(FLIGHT_NOT_ELIGIBLE_REASONS).size);
});

test("flight durations: the intro never waits; classes are ordered", () => {
  assert.equal(FLIGHT_CLASS_DURATION_MINUTES.intro.min, 0);
  assert.equal(FLIGHT_CLASS_DURATION_MINUTES.intro.default, 0);
  assert.ok(FLIGHT_CLASS_DURATION_MINUTES.intro.max <= 1);
  let previous = -1;
  for (const c of FLIGHT_CLASSES) {
    const d = FLIGHT_CLASS_DURATION_MINUTES[c];
    assert.ok(d.min <= d.default && d.default <= d.max, c);
    assert.ok(d.min > previous || c === "intro", c);
    previous = d.min;
  }
});

test("Release 1 templates carry no personality: trait deltas omitted or zero (D-019)", () => {
  const choice = (traitDeltas) => ({ choiceId: "watch", textKey: "story.x.choice", outcomeTextKey: "story.x.outcome", traitDeltas, rewardItemId: null });
  const r1 = template("ark.cloud-shapes");
  assert.ok(storyTemplateFitsRelease(r1));
  assert.ok(storyTemplateFitsRelease({ ...r1, choices: [choice({})] }));
  assert.ok(storyTemplateFitsRelease({ ...r1, choices: [choice({ tranquility: 0 })] }));
  assert.ok(!storyTemplateFitsRelease({ ...r1, choices: [choice({ tranquility: 2 })] }), "no traits in Release 1");
  const p1 = template("first_shore.tide-pool");
  assert.ok(storyTemplateFitsRelease({ ...p1, choices: [choice({ tranquility: 2 })] }), "P1 may move traits");
  assert.ok(!storyTemplateFitsRelease({ ...p1, choices: [choice({}), choice({}), choice({}), choice({})] }), "at most three choices");
});

test("personality: six traits, bounded and never negative (P1-ready)", () => {
  assert.deepEqual([...PERSONALITY_TRAITS], ["curiosity", "courage", "kindness", "playfulness", "tranquility", "sociability"]);
  assert.ok(traitDeltasValid({ tranquility: 2 }));
  assert.ok(traitDeltasValid({ curiosity: TRAIT_DELTA_MAX, courage: 1 }));
  assert.ok(!traitDeltasValid({ courage: -1 }), "no punishing branch");
  assert.ok(!traitDeltasValid({ courage: TRAIT_DELTA_MAX + 1 }));
  assert.ok(!traitDeltasValid({ courage: 1, kindness: 1, curiosity: 1 }), "at most two traits per choice");
  assert.ok(!traitDeltasValid({ spirituality: 1 }), "no spiritual grading");
});

// ── Release 1 fixture ────────────────────────────────────────────────────────

test("the Release 1 fixture: the Ark region, the intro and placeholder Ark stories, and intro_claimed", () => {
  assert.deepEqual(FIXTURE.regions.map((r) => r.regionKey), ["ark"]);
  const ark = FIXTURE.regions[0];
  assert.equal(ark.narrativeVersion, REGIONS.ark.narrativeVersion);
  assert.equal(ark.sceneAssetId, REGIONS.ark.sceneAssetId);
  assert.equal(ark.titleKey, REGIONS.ark.titleKey);
  assert.deepEqual(FIXTURE.milestones, [{ milestone: "intro_claimed", regionKey: "ark", templateId: "ark.intro", flightKind: "intro" }]);
  const [intro, ...stories] = FIXTURE.templates;
  assert.equal(intro.templateId, MILESTONES.intro_claimed.templateId);
  assert.equal(intro.kind, "intro");
  assert.equal(intro.milestone, "intro_claimed");
  assert.equal(intro.repeatPolicy, "once");
  // D-019: 2-3 placeholder Ark stories for the daily standard flights (the reviewed set is about 8).
  assert.ok(stories.length >= 2 && stories.length <= 3, `${stories.length} placeholder stories`);
  for (const t of stories) {
    assert.equal(t.kind, "repeatable", t.templateId);
    assert.equal(t.regionKey, "ark", t.templateId);
    assert.equal(t.milestone, null, t.templateId);
    assert.equal(t.repeatPolicy, "after_exhaustion", t.templateId);
    assert.deepEqual(t.prerequisiteMilestones, ["intro_claimed"], t.templateId);
  }
  for (const t of FIXTURE.templates) {
    assert.equal(t.release, "R1", t.templateId);
    assert.deepEqual(t.choices, [], `${t.templateId}: no choices or traits in Release 1`);
    assert.ok(storyTemplateFitsRelease(t), t.templateId);
    assert.equal(t.editorialStatus, "draft", `${t.templateId}: the founder reviews the copy`);
  }
});

test("every template in the fixture follows the template contract", () => {
  const keepsakes = new Map(FIXTURE.keepsakes.map((k) => [k.itemId, k]));
  for (const t of FIXTURE.templates) {
    assert.match(t.templateId, STORY_TEMPLATE_ID_PATTERN);
    assert.ok(Number.isInteger(t.version) && t.version >= 1);
    assert.ok(REGION_KEYS.includes(t.regionKey));
    assert.ok(t.templateId.startsWith(`${t.regionKey}.`));
    assert.equal(t.narrativeVersion, REGIONS[t.regionKey].narrativeVersion);
    assert.ok(STORY_TEMPLATE_KINDS.includes(t.kind));
    assert.ok(["R1", "P1", "P2"].includes(t.release));
    assert.ok(EDITORIAL_STATUSES.includes(t.editorialStatus));
    assert.ok(REPEAT_POLICIES.includes(t.repeatPolicy));
    assert.ok([0, 1, 2, 3].includes(t.minGrowthStage));
    assert.ok(t.choices.length <= 3);
    for (const c of t.choices) assert.ok(traitDeltasValid(c.traitDeltas), c.choiceId);
    for (const key of Object.values(t.textKeys)) assert.match(key, /^story\.[a-z0-9_.-]+\.[a-zA-Z]+$/, "i18n keys, never text (D-009)");
    assert.ok(t.artAssetId in ASSET_REGISTRY, t.artAssetId);
    if (t.rewardItemId) {
      assert.match(t.rewardItemId, KEEPSAKE_ID_PATTERN);
      assert.ok(keepsakes.has(t.rewardItemId), t.rewardItemId);
    }
    assert.equal(t.scriptureLink, null, "no Scripture text or unreviewed link in the fixture (rule 1)");
  }
  for (const k of FIXTURE.keepsakes) {
    assert.match(k.itemId, KEEPSAKE_ID_PATTERN);
    assert.ok(k.iconAssetId in ASSET_REGISTRY, k.iconAssetId);
  }
});

// ── Flights: the model ───────────────────────────────────────────────────────

test("the intro flight: free, no forced wait, claims intro_claimed once", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  assert.equal(server.energy(USER), 0);
  const { start, claim } = flyIntro(server, T0);
  assert.equal(start.adventure.run.flightClass, "intro");
  assert.equal(start.adventure.run.startedAtUtc, start.adventure.run.returnsAtUtc, "back immediately");
  assert.deepEqual(start.award, [{ source: "adventure_step", xp: 0, energy: -0 }]);
  assert.equal(start.adventure.run.templateId, "ark.intro");
  assert.deepEqual(claim.adventure.storyMilestones, ["intro_claimed"]);
  assert.deepEqual(claim.milestones, [{ kind: "story_milestone", value: "intro_claimed" }]);
  assert.equal(claim.adventure.run.rewardItemId, "keepsake.feather");
  // Once per user.
  const again = server.settle(USER, step("start", "intro", randomUUID(), T0 + MINUTE), T0 + MINUTE);
  assert.equal(again.notEligibleReason, "intro_already_claimed");
});

test("milestones can't duplicate: replays, a second claim, two devices", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  const runId = randomUUID();
  server.settle(USER, step("start", "intro", runId, T0), T0);
  const claimReq = step("claim", "intro", runId, T0);
  const first = server.settle(USER, claimReq, T0);
  assert.deepEqual(first.adventure.storyMilestones, ["intro_claimed"]);
  // The same request retried (lost response): replayed, nothing new.
  const replay = server.settle(USER, { ...claimReq, clientSentAtUtc: new Date(T0 + 5000).toISOString() }, T0 + 5000);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.adventure.storyMilestones, []);
  assert.deepEqual(replay.milestones, []);
  // The same session id with a different body is a conflict.
  assert.equal(server.settle(USER, { ...claimReq, choiceId: "x" }, T0 + 6000).error, "session_conflict");
  // Another device claims the same run with its own session: refused.
  const other = server.settle(USER, step("claim", "intro", runId, T0 + 7000), T0 + 7000);
  assert.equal(other.notEligibleReason, "already_claimed");
  assert.equal(server.users.get(USER).milestones.size, 1);
});

test("one active flight; one standard flight per local day; standard needs the intro first", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  server.earnEnergy(USER, 60);
  assert.equal(server.settle(USER, step("start", "standard", randomUUID(), T0), T0).notEligibleReason, "intro_not_claimed");
  flyIntro(server, T0);
  const runId = randomUUID();
  const started = server.settle(USER, step("start", "standard", runId, T0 + MINUTE), T0 + MINUTE);
  assert.equal(started.status, "settled");
  assert.equal(started.adventure.run.flightClass, "early");
  assert.equal(server.energy(USER), 0, "the flight spent its energy");
  server.earnEnergy(USER, 60);
  // While the first is away (or back but unclaimed), nothing else starts.
  assert.equal(server.settle(USER, step("start", "standard", randomUUID(), T0 + 2 * MINUTE), T0 + 2 * MINUTE).notEligibleReason, "active_flight");
  const back = Date.parse(started.adventure.run.returnsAtUtc);
  assert.equal(server.settle(USER, step("start", "standard", randomUUID(), back + MINUTE), back + MINUTE).notEligibleReason, "active_flight");
  server.settle(USER, step("claim", "standard", runId, back + MINUTE), back + MINUTE);
  // Same local day: flown today, energy kept for tomorrow.
  assert.equal(server.settle(USER, step("start", "standard", randomUUID(), back + 2 * MINUTE), back + 2 * MINUTE).notEligibleReason, "flown_today");
  assert.equal(server.energy(USER), 60, "readiness carries over");
  // Next local day: fine.
  assert.equal(server.settle(USER, step("start", "standard", randomUUID(), T0 + DAY), T0 + DAY).status, "settled");
});

test("energy: a standard flight needs a full bar; the claim is free", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  server.earnEnergy(USER, 40);
  assert.equal(server.settle(USER, step("start", "standard", randomUUID(), T0 + MINUTE), T0 + MINUTE).notEligibleReason, "energy_low");
  server.earnEnergy(USER, 20);
  const { claim } = (() => {
    const runId = randomUUID();
    const s = server.settle(USER, step("start", "standard", runId, T0 + 2 * MINUTE), T0 + 2 * MINUTE);
    const back = Date.parse(s.adventure.run.returnsAtUtc);
    return { claim: server.settle(USER, step("claim", "standard", runId, back), back) };
  })();
  assert.deepEqual(claim.award, []);
});

test("a claim before the return is refused; the timer is the server's", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  server.earnEnergy(USER, 60);
  const runId = randomUUID();
  const s = server.settle(USER, step("start", "standard", runId, T0 + MINUTE), T0 + MINUTE);
  const back = Date.parse(s.adventure.run.returnsAtUtc);
  // A device clock running ahead can't bring the dove home early: the server checks its own clock.
  const early = step("claim", "standard", runId, back + DAY);
  assert.equal(server.settle(USER, early, back - MINUTE).notEligibleReason, "not_returned_yet");
  assert.equal(runState(s.adventure.run, new Date(back - 1).toISOString()), "in_progress");
  assert.equal(runState(s.adventure.run, new Date(back).toISOString()), "ready");
  assert.equal(runState({ ...s.adventure.run, claimedAtUtc: new Date(back).toISOString() }, new Date(back).toISOString()), "completed");
  // A fresh claim after the return works.
  assert.equal(server.settle(USER, step("claim", "standard", runId, back), back).status, "settled");
});

test("a late or offline claim works, however late it arrives", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  // The intro claim is made offline in onboarding and syncs three weeks later.
  const runId = randomUUID();
  server.settle(USER, step("start", "intro", runId, T0), T0);
  const offlineClaim = step("claim", "intro", runId, T0 + 2000); // built on the device at T0 + 2 s
  const synced = server.settle(USER, offlineClaim, T0 + 21 * DAY);
  assert.equal(synced.status, "settled");
  assert.deepEqual(synced.adventure.storyMilestones, ["intro_claimed"], "past the 14-day reward window, the story still counts");
  // A standard flight left unclaimed for a month: still claimable, still the same story.
  server.earnEnergy(USER, 60);
  const standardId = randomUUID();
  const s = server.settle(USER, step("start", "standard", standardId, T0 + 22 * DAY), T0 + 22 * DAY);
  const late = server.settle(USER, step("claim", "standard", standardId, T0 + 52 * DAY), T0 + 52 * DAY);
  assert.equal(late.status, "settled");
  assert.equal(late.adventure.run.templateId, s.adventure.run.templateId);
});

test("missed days resume safely: same milestone next, nothing lost, nothing harmed", () => {
  const server = createServer({ catalogue: P1_CATALOGUE, releases: ALL_RELEASES });
  flyIntro(server, T0);
  flyStandard(server, T0 + DAY); // first standard flight
  const before = server.progress(USER);
  assert.equal(milestoneDue(before, ALL_RELEASES), "olive_leaf_found");
  const energyBefore = server.energy(USER);
  // Thirty days of nothing.
  const after = server.progress(USER);
  assert.deepEqual(after, before, "progress has no clock in it");
  assert.equal(server.energy(USER), energyBefore, "energy never decays");
  // The next flight, a month later, is still the olive leaf.
  const { start, claim } = flyStandard(server, T0 + 31 * DAY);
  assert.equal(start.adventure.run.templateId, "ark.olive-leaf");
  assert.deepEqual(claim.adventure.storyMilestones, ["olive_leaf_found"]);
});

test("the olive leaf is deterministic: the second standard flight, whatever the date", () => {
  for (const offsetDays of [1, 2, 9, 40]) {
    const server = createServer({ catalogue: P1_CATALOGUE, releases: ALL_RELEASES });
    flyIntro(server, T0);
    const first = flyStandard(server, T0 + offsetDays * DAY);
    assert.notEqual(first.start.adventure.run.templateId, "ark.olive-leaf");
    const second = flyStandard(server, T0 + (offsetDays * 2 + 1) * DAY);
    assert.equal(second.start.adventure.run.templateId, "ark.olive-leaf", `offset ${offsetDays}`);
  }
});

test("the whole arc unlocks by milestones, in order (P1 content switched on)", () => {
  const server = createServer({ catalogue: P1_CATALOGUE, releases: ALL_RELEASES });
  flyIntro(server, T0);
  const reached = [];
  let day = 1;
  while (reached.length < 3 && day < 30) {
    const { claim } = flyStandard(server, T0 + day * DAY);
    reached.push(...claim.adventure.storyMilestones);
    if (claim.adventure.storyMilestones.includes("land_discovered")) {
      assert.deepEqual(claim.adventure.unlockedRegions, ["first_shore"]);
      assert.ok(unlockedRegions(server.progress(USER), ALL_RELEASES).includes("first_shore"));
    }
    day += 1;
  }
  assert.deepEqual(reached, ["olive_leaf_found", "land_discovered", "nest_established"]);
  assert.ok(day - 1 <= 7, `the prologue takes about a week of flights, took ${day - 1}`);
  assert.deepEqual(unlockedRegions(server.progress(USER), ALL_RELEASES), ["ark", "first_shore", "olive_grove"]);
  // Two shore discoveries came before the nest, and the nest flight itself leaves from the shore.
  assert.equal(server.progress(USER).distinctDiscoveries.first_shore, 3);
});

test("Release 1: daily Ark flights; P1 milestones and stories never come due; no repeats before exhaustion", () => {
  const server = createServer({ catalogue: P1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  const seen = [];
  for (let day = 1; day <= 6; day += 1) {
    const { start } = flyStandard(server, T0 + day * DAY);
    assert.equal(start.adventure.run.regionKey, "ark");
    assert.equal(start.adventure.run.milestone, null);
    assert.equal(R1_CATALOGUE.find((t) => t.templateId === start.adventure.run.templateId).release, "R1");
    seen.push(start.adventure.run.templateId);
  }
  const n = ARK_STORIES.length;
  assert.deepEqual(seen.slice(0, n).sort(), ARK_STORIES);
  assert.deepEqual(seen.slice(n, 2 * n), seen.slice(0, n), "then they cycle, least recently seen first");
  assert.equal(milestoneDue(server.progress(USER), RELEASE_1_STORY_RELEASES), null);
  // Asking for a locked region is refused.
  server.earnEnergy(USER, 60);
  const locked = server.settle(USER, step("start", "standard", randomUUID(), T0 + 9 * DAY, { regionKey: "first_shore" }), T0 + 9 * DAY);
  assert.equal(locked.notEligibleReason, "region_locked");
});

test("early flights first, then standard length", () => {
  const server = createServer({ catalogue: R1_CATALOGUE, releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  const classes = [];
  for (let day = 1; day <= EARLY_FLIGHTS_BEFORE_STANDARD + 1; day += 1) classes.push(flyStandard(server, T0 + day * DAY).start.adventure.run.flightClass);
  assert.deepEqual(classes, [...Array(EARLY_FLIGHTS_BEFORE_STANDARD).fill("early"), "standard"]);
});

test("standard flights switched off, or no eligible story: refused, never invented", () => {
  const offProgress = { claimedMilestones: ["intro_claimed"], completedStandardFlights: 0, distinctDiscoveries: {}, growthStage: 0 };
  const refused = decideStart({
    kind: "standard",
    requestedRegion: null,
    progress: offProgress,
    energy: 60,
    hasActiveRun: false,
    standardFlightsStartedToday: 0,
    templates: R1_CATALOGUE,
    history: {},
    releases: [],
  });
  assert.equal(refused.reason, "no_eligible_template");
  const server = createServer({ catalogue: [introTemplate], releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  server.earnEnergy(USER, 60);
  const r = server.settle(USER, step("start", "standard", randomUUID(), T0 + DAY), T0 + DAY);
  assert.equal(r.notEligibleReason, "no_eligible_template");
  assert.equal(server.energy(USER), 60, "nothing spent");
});

test("a template is reserved at start; retiring it never breaks a started flight", () => {
  const catalogue = R1_CATALOGUE.map((t) => ({ ...t }));
  const server = createServer({ catalogue, releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  server.earnEnergy(USER, 60);
  const runId = randomUUID();
  const s = server.settle(USER, step("start", "standard", runId, T0 + DAY), T0 + DAY);
  const reserved = catalogue.find((t) => t.templateId === s.adventure.run.templateId);
  // Retire it while the dove is away.
  reserved.editorialStatus = "retired";
  reserved.enabled = false;
  const back = Date.parse(s.adventure.run.returnsAtUtc);
  const claim = server.settle(USER, step("claim", "standard", runId, back), back);
  assert.equal(claim.status, "settled");
  assert.equal(claim.adventure.run.templateId, reserved.templateId);
  assert.equal(claim.adventure.run.templateVersion, 1);
  assert.equal(claim.adventure.run.rewardItemId, reserved.rewardItemId);
  // ...and it is never offered again.
  for (let day = 2; day <= 6; day += 1) assert.notEqual(flyStandard(server, T0 + day * DAY).start.adventure.run.templateId, reserved.templateId);
});

test("a choice must belong to the reserved story", () => {
  const withChoice = template("ark.cloud-shapes", {
    choices: [{ choiceId: "watch", textKey: "story.x.choice", outcomeTextKey: "story.x.outcome", traitDeltas: { tranquility: 2 }, rewardItemId: null }],
  });
  const server = createServer({ catalogue: [introTemplate, withChoice], releases: RELEASE_1_STORY_RELEASES });
  flyIntro(server, T0);
  server.earnEnergy(USER, 60);
  const runId = randomUUID();
  const s = server.settle(USER, step("start", "standard", runId, T0 + DAY), T0 + DAY);
  const back = Date.parse(s.adventure.run.returnsAtUtc);
  assert.equal(server.settle(USER, step("claim", "standard", runId, back, { choiceId: "fly-away" }), back).notEligibleReason, "invalid_choice");
  assert.equal(server.settle(USER, step("claim", "standard", runId, back, { choiceId: "watch" }), back).adventure.run.choiceId, "watch");
});

test("the unlock policy never reads a date", () => {
  const progress = { claimedMilestones: ["intro_claimed"], completedStandardFlights: 1, distinctDiscoveries: {}, growthStage: 0 };
  const input = (requested) => ({
    kind: "standard",
    requestedRegion: requested,
    progress,
    energy: 60,
    hasActiveRun: false,
    standardFlightsStartedToday: 0,
    templates: P1_CATALOGUE,
    history: {},
    releases: ALL_RELEASES,
  });
  const a = decideStart(input(null));
  assert.equal(a.ok && a.template.templateId, "ark.olive-leaf");
  assert.deepEqual(decideStart(input(null)), a, "same progress, same answer");
  assert.equal(decideStart(input("first_shore")).reason, "region_locked", "a due milestone is the only destination");
});

// ── Asset registry ───────────────────────────────────────────────────────────

test("asset ids follow the pattern; every entry is well formed", () => {
  for (const [id, entry] of Object.entries(ASSET_REGISTRY)) {
    assert.match(id, ASSET_ID_PATTERN, id);
    assert.ok(["R1", "P1", "P2"].includes(entry.release), id);
    assert.equal(typeof entry.placeholder, "boolean", id);
    if (entry.kind === "image") {
      assert.match(entry.file, /^assets\/[a-z0-9/_-]+\.png$/, id);
      if (entry.fallbackColorRole !== null) assert.ok(entry.fallbackColorRole in lightColors, `${id}: ${entry.fallbackColorRole}`);
    } else if (entry.kind === "scene") {
      assert.deepEqual(Object.keys(entry.layers), [...SCENE_LAYERS], id);
      const fallback = ASSET_REGISTRY[entry.fallbackAssetId];
      assert.equal(fallback?.kind, "image", `${id} has a static fallback`);
      assert.notEqual(fallback.fallbackColorRole, null, `${id}: missing art falls back to a plain colour`);
      if (entry.release === "R1") assert.equal(fallback.release, "R1");
    } else {
      assert.equal(entry.kind, "rive", id);
      assert.match(entry.file, /^assets\/rive\/[a-z-]+\.riv$/, id);
    }
  }
});

test("the companion rig in the registry matches the companion contract", () => {
  const rig = ASSET_REGISTRY[COMPANION_RIG_ASSET_ID];
  assert.equal(rig.kind, "rive");
  assert.equal(rig.file, COMPANION_RIVE.file);
  assert.equal(rig.artboard, COMPANION_RIVE.artboard);
  assert.equal(rig.stateMachine, COMPANION_RIVE.stateMachine);
  assert.equal(rig.viewModel, COMPANION_RIVE.viewModel);
  assert.deepEqual(Object.keys(rig.fallbacks).sort(), [...COMPANION_PERSISTENT_STATES].sort());
  for (const state of COMPANION_PERSISTENT_STATES) {
    const id = rig.fallbacks[state];
    const expected = COMPANION_ASSET.fallbackImages[state];
    if (expected === null) assert.equal(id, null, state);
    else assert.equal(ASSET_REGISTRY[id].file, expected, state);
  }
});

test("every region's scene is registered; Release 1 has the Ark scene with a fallback", () => {
  for (const key of REGION_KEYS) {
    const scene = ASSET_REGISTRY[REGIONS[key].sceneAssetId];
    assert.equal(scene?.kind, "scene", key);
    assert.equal(scene.release, REGIONS[key].release, key);
  }
  const r1Scenes = Object.entries(ASSET_REGISTRY).filter(([, e]) => e.kind === "scene" && e.release === "R1").map(([id]) => id);
  assert.deepEqual(r1Scenes, ["scene.ark"]);
});
