// Flight and story contract, version 1.1.0 (draft). Ticket BW-G1-07, owners A4 + A1.
// Human-readable contract: docs/contracts/flight.md. Keep the two in step.
//
// "Flight" is the display term (D-017). Internal identifiers keep "adventure":
// settle_adventure_step, adventureRunId, adventure_runs, adventure_started.
//
// Plain types, constants and dependency-free pure functions only (type-only
// imports, erased at load), so Node can load this file directly in
// lib/contracts/flight.test.mjs. The functions are the reference rules that
// settle_adventure_step (A1, SQL) must implement; the tests pin them down.

import type { ActivitySessionId } from "./ids";
import type { CompanionGrowthStage } from "./companion";

export const FLIGHT_CONTRACT_VERSION = "1.1.0";
export const FLIGHT_CONTRACT_STATUS = "draft";

/** ISO 8601 instant in UTC with milliseconds (the settlement contract's UtcInstant). */
export type UtcInstant = string;

/**
 * What ships when. "R1" is Release 1 (P0); P1 and P2 are later (EXECUTION_PLAN §1).
 * Release 1 (D-018, D-019): the Ark, the intro flight, and daily standard
 * flights from the Ark with a small reviewed set of Ark stories. The olive
 * leaf, the First Shore, the Olive Grove and personality are P1: typed and
 * keyed here now, never offered while P1 is off.
 */
export const STORY_RELEASES = ["R1", "P1", "P2"] as const;
export type StoryRelease = (typeof STORY_RELEASES)[number];

/** Releases whose story content is switched on in this build. Server config, not an app constant in G2. */
export const RELEASE_1_STORY_RELEASES: readonly StoryRelease[] = ["R1"];

// ── Regions ──────────────────────────────────────────────────────────────────

/** Logical region keys (addendum: "ark, first_shore, olive_grove"). Stable forever. */
export const REGION_KEYS = ["ark", "first_shore", "olive_grove"] as const;
export type RegionKey = (typeof REGION_KEYS)[number];

export interface RegionSpec {
  /** Bumped when the region's story is rewritten. Every run records the version it was flown under. */
  narrativeVersion: number;
  release: StoryRelease;
  /** The milestone that opens the region. Null: open from the start. Never a calendar date. */
  unlockedBy: StoryMilestone | null;
  /** i18n key for the region's name (D-009). */
  titleKey: string;
  /** Scene in the asset registry (lib/contracts/assets.ts). */
  sceneAssetId: string;
}

export const REGIONS: Readonly<Record<RegionKey, RegionSpec>> = {
  ark: { narrativeVersion: 1, release: "R1", unlockedBy: null, titleKey: "story.region.ark.title", sceneAssetId: "scene.ark" },
  first_shore: {
    narrativeVersion: 1,
    release: "P1",
    unlockedBy: "land_discovered",
    titleKey: "story.region.firstShore.title",
    sceneAssetId: "scene.first_shore",
  },
  olive_grove: {
    narrativeVersion: 1,
    release: "P1",
    unlockedBy: "nest_established",
    titleKey: "story.region.oliveGrove.title",
    sceneAssetId: "scene.olive_grove",
  },
};

// ── Story milestones ─────────────────────────────────────────────────────────

/** In story order. Each is claimed at most once per user, through settle_adventure_step. */
export const STORY_MILESTONES = ["intro_claimed", "olive_leaf_found", "land_discovered", "nest_established"] as const;
export type StoryMilestone = (typeof STORY_MILESTONES)[number];

export interface MilestonePrerequisites {
  /** Milestones already claimed. */
  milestones: readonly StoryMilestone[];
  /** Completed (claimed) standard flights, counted over all time: never per day or per week. */
  minCompletedStandardFlights: number;
  /** Distinct story templates completed in a region (addendum: "two distinct shore discoveries"). */
  minDistinctDiscoveries: { regionKey: RegionKey; count: number } | null;
}

export interface MilestoneSpec {
  release: StoryRelease;
  /** Where the milestone's flight goes. While the milestone is due, it is the only eligible destination. */
  regionKey: RegionKey;
  /** The milestone's story template: chosen deterministically, never at random. */
  templateId: StoryTemplateId;
  /** "intro" is the onboarding flight; every other milestone arrives on a standard flight. */
  flightKind: FlightKind;
  requires: MilestonePrerequisites;
  /** Region this milestone opens, if any. */
  unlocksRegion: RegionKey | null;
}

/**
 * The unlock policy: milestone flags and completed flights, never calendar
 * days (addendum "recommended unlock policy"; provisional prerequisites,
 * open question 2). A typical active user sees the olive leaf on their second
 * standard flight and land on their third.
 */
export const MILESTONES: Readonly<Record<StoryMilestone, MilestoneSpec>> = {
  intro_claimed: {
    release: "R1",
    regionKey: "ark",
    templateId: "ark.intro",
    flightKind: "intro",
    requires: { milestones: [], minCompletedStandardFlights: 0, minDistinctDiscoveries: null },
    unlocksRegion: null,
  },
  olive_leaf_found: {
    release: "P1",
    regionKey: "ark",
    templateId: "ark.olive-leaf",
    flightKind: "standard",
    requires: { milestones: ["intro_claimed"], minCompletedStandardFlights: 1, minDistinctDiscoveries: null },
    unlocksRegion: null,
  },
  land_discovered: {
    release: "P1",
    regionKey: "ark",
    templateId: "ark.land-sighted",
    flightKind: "standard",
    requires: { milestones: ["olive_leaf_found"], minCompletedStandardFlights: 2, minDistinctDiscoveries: null },
    unlocksRegion: "first_shore",
  },
  nest_established: {
    release: "P1",
    regionKey: "first_shore",
    templateId: "first_shore.a-place-to-call-home",
    flightKind: "standard",
    requires: {
      milestones: ["land_discovered"],
      minCompletedStandardFlights: 3,
      minDistinctDiscoveries: { regionKey: "first_shore", count: 2 },
    },
    unlocksRegion: "olive_grove",
  },
};

/** What the server knows about a user's story. Derived from claimed runs and milestones; never from dates. */
export interface StoryProgress {
  claimedMilestones: readonly StoryMilestone[];
  completedStandardFlights: number;
  /** Distinct templates completed per region (standard flights only). */
  distinctDiscoveries: Readonly<Partial<Record<RegionKey, number>>>;
  growthStage: CompanionGrowthStage;
}

// ── Flights ──────────────────────────────────────────────────────────────────

/** "intro": the onboarding flight, free and once per user. "standard": everything else. */
export const FLIGHT_KINDS = ["intro", "standard"] as const;
export type FlightKind = (typeof FLIGHT_KINDS)[number];

/** When each kind of flight ships: both in Release 1 (D-019: daily standard flights from the Ark). */
export const FLIGHT_KIND_RELEASE: Readonly<Record<FlightKind, StoryRelease>> = { intro: "R1", standard: "R1" };

/** Flight lengths (addendum "flight class"). Durations are provisional server config (`flight_rules`). */
export const FLIGHT_CLASSES = ["intro", "early", "standard", "extended", "expedition"] as const;
export type FlightClass = (typeof FLIGHT_CLASSES)[number];

export const FLIGHT_CLASS_DURATION_MINUTES: Readonly<
  Record<FlightClass, { min: number; max: number; default: number; release: StoryRelease }>
> = {
  /** Immediate: never a forced wait. The server may allow up to one minute, in the background. */
  intro: { min: 0, max: 1, default: 0, release: "R1" },
  early: { min: 30, max: 60, default: 45, release: "R1" },
  standard: { min: 120, max: 240, default: 180, release: "R1" },
  extended: { min: 360, max: 480, default: 420, release: "P1" },
  expedition: { min: 1440, max: 4320, default: 2880, release: "P2" },
};

/** Standard flights use the "early" class until this many have been completed. Provisional. */
export const EARLY_FLIGHTS_BEFORE_STANDARD = 3;

/** Energy a standard flight spends at start (the settlement contract's STANDARD_ADVENTURE_ENERGY_COST). */
export const STANDARD_FLIGHT_ENERGY_COST = 60;
/** At most one standard flight starts per local day (the settlement contract's daily cap). The intro is extra. */
export const STANDARD_FLIGHTS_PER_LOCAL_DAY = 1;
/** One active (unclaimed) flight at a time, intro included. */
export const MAX_ACTIVE_FLIGHTS = 1;

/**
 * The addendum's four flight states. available: a flight can start (the
 * companion's `ready` activity). in_progress: the dove is away. ready: back
 * with a discovery, waiting to be claimed (the claim never expires).
 * completed: claimed. A run is only ever in_progress, ready or completed;
 * "available" describes the user, when no run is active.
 */
export const FLIGHT_STATES = ["available", "in_progress", "ready", "completed"] as const;
export type FlightState = (typeof FLIGHT_STATES)[number];
export type RunState = Exclude<FlightState, "available">;

/** One flight. Written only by settle_adventure_step (table `adventure_runs`). */
export interface FlightRun {
  /** UUIDv4 created on the device when the user starts the flight (settlement contract). */
  adventureRunId: string;
  kind: FlightKind;
  flightClass: FlightClass;
  regionKey: RegionKey;
  /** The region's narrative version when the flight started. */
  narrativeVersion: number;
  /** The template reserved at start. A later retirement never changes it. */
  templateId: StoryTemplateId;
  templateVersion: number;
  /** Server clock at start. Never the device's. */
  startedAtUtc: UtcInstant;
  /** Server clock: startedAtUtc + the class duration. The flight is ready from this instant. */
  returnsAtUtc: UtcInstant;
  /** Local date of the start, for the one-standard-flight-per-day rule. */
  localDate: string;
  startSessionId: ActivitySessionId;
  claimedAtUtc: UtcInstant | null;
  claimSessionId: ActivitySessionId | null;
  /** The story choice made at claim (P1; null in Release 1). */
  choiceId: string | null;
  /** The keepsake granted at claim, from the template (or the chosen branch). */
  rewardItemId: KeepsakeId | null;
  /** The milestone this flight's template claims, if any. */
  milestone: StoryMilestone | null;
}

/** Why a start or claim was refused (settlement error `not_eligible`, with this detail). */
export const FLIGHT_NOT_ELIGIBLE_REASONS = [
  "energy_low",
  "active_flight",
  "flown_today",
  "intro_already_claimed",
  "intro_not_claimed",
  "region_locked",
  "no_eligible_template",
  "unknown_run",
  "not_returned_yet",
  "already_claimed",
  "invalid_choice",
] as const;
export type FlightNotEligibleReason = (typeof FLIGHT_NOT_ELIGIBLE_REASONS)[number];

/** What settle_adventure_step adds to a settled response (settlement contract 1.2.0, optional field `adventure`). */
export interface AdventureStepResult {
  run: FlightRun;
  /** Story milestones first claimed by this step. Empty on a replay. */
  storyMilestones: StoryMilestone[];
  /** Regions first unlocked by this step. Empty on a replay. */
  unlockedRegions: RegionKey[];
}

// ── Story templates ──────────────────────────────────────────────────────────

/** `<region>.<slug>`, for example `ark.intro`. Stable forever; content changes make a new version. */
export type StoryTemplateId = string;
export const STORY_TEMPLATE_ID_PATTERN = /^(ark|first_shore|olive_grove)\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `keepsake.<slug>`. */
export type KeepsakeId = string;
export const KEEPSAKE_ID_PATTERN = /^keepsake\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const STORY_TEMPLATE_KINDS = ["intro", "milestone", "repeatable"] as const;
export type StoryTemplateKind = (typeof STORY_TEMPLATE_KINDS)[number];

/** Same lifecycle as content (content-schema contract), plus retirement. */
export const EDITORIAL_STATUSES = ["draft", "reviewed", "published", "retired"] as const;
export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number];

/**
 * "once": milestone and intro stories. "after_exhaustion": a repeatable story
 * is not offered again until every eligible story in its region has been
 * seen, then they cycle, least recently seen first.
 */
export const REPEAT_POLICIES = ["once", "after_exhaustion"] as const;
export type RepeatPolicy = (typeof REPEAT_POLICIES)[number];

/** Personality traits (addendum). P1: typed now, stored and shown only from P1. */
export const PERSONALITY_TRAITS = ["curiosity", "courage", "kindness", "playfulness", "tranquility", "sociability"] as const;
export type PersonalityTrait = (typeof PERSONALITY_TRAITS)[number];
export type PersonalityTraits = Readonly<Record<PersonalityTrait, number>>;
export const PERSONALITY_RELEASE: StoryRelease = "P1";
/** Trait values are clamped to this range. */
export const TRAIT_RANGE = { min: 0, max: 100 } as const;
/** A choice changes each trait by 0..this. Never negative: every branch is pleasant (addendum). */
export const TRAIT_DELTA_MAX = 3;
/** A choice changes at most this many traits. */
export const TRAIT_DELTAS_PER_CHOICE_MAX = 2;

export interface StoryChoice {
  /** `<slug>`, unique within the template. */
  choiceId: string;
  textKey: string;
  outcomeTextKey: string;
  traitDeltas: Readonly<Partial<Record<PersonalityTrait, number>>>;
  /** Overrides the template's keepsake for this branch; null keeps it. */
  rewardItemId: KeepsakeId | null;
}

/** A reference to reviewed Scripture: never its text (rule 1). Shown apart from story text. */
export interface StoryScriptureLink {
  /** A content passage path, or a plain reference when the passage is not in a unit. */
  passagePath: string | null;
  ref: { book: string; chapter: number; verseStart: number; verseEnd: number };
  edition: "engwebp";
  /** Only reviewed links are ever attached; never chosen by keyword (addendum). */
  reviewed: true;
}

/** The addendum's template contract. Draft: A4 owns the content, A1 the table. */
export interface StoryTemplate {
  templateId: StoryTemplateId;
  /** From 1. A published version is immutable; any change is a new version. */
  version: number;
  regionKey: RegionKey;
  narrativeVersion: number;
  kind: StoryTemplateKind;
  /** Offered only when this release is switched on (Release 1: the intro and the Ark set, D-019). */
  release: StoryRelease;
  /** The milestone a "milestone" or "intro" template claims; null for repeatables. */
  milestone: StoryMilestone | null;
  minGrowthStage: CompanionGrowthStage;
  prerequisiteMilestones: readonly StoryMilestone[];
  /** i18n keys; the text lives per locale (D-009). Story text is fiction, kept apart from Scripture (rule 8). */
  textKeys: { title: string; story: string };
  /** Scene or art in the asset registry. */
  artAssetId: string;
  /** 0 to 3 choices. In Release 1 trait deltas are omitted or zero (personality is P1, D-019); see storyTemplateFitsRelease. */
  choices: readonly StoryChoice[];
  rewardItemId: KeepsakeId | null;
  scriptureLink: StoryScriptureLink | null;
  editorialStatus: EditorialStatus;
  /** Off switch for a version without retiring it. */
  enabled: boolean;
  repeatPolicy: RepeatPolicy;
}

export interface Keepsake {
  itemId: KeepsakeId;
  nameKey: string;
  iconAssetId: string;
}

/** Per-template history used to avoid repeats (from the user's reserved runs). */
export type TemplateHistory = Readonly<Record<StoryTemplateId, { count: number; lastStartedAtUtc: UtcInstant }>>;

// ── Reference rules (the server implements these; tests pin them) ────────────

/** A run's state from server timestamps. `serverNowUtc` is the server clock, never the device's. */
export function runState(run: Pick<FlightRun, "returnsAtUtc" | "claimedAtUtc">, serverNowUtc: UtcInstant): RunState {
  if (run.claimedAtUtc !== null) return "completed";
  return Date.parse(serverNowUtc) >= Date.parse(run.returnsAtUtc) ? "ready" : "in_progress";
}

export function prerequisitesMet(requires: MilestonePrerequisites, progress: StoryProgress): boolean {
  if (!requires.milestones.every((m) => progress.claimedMilestones.includes(m))) return false;
  if (progress.completedStandardFlights < requires.minCompletedStandardFlights) return false;
  const d = requires.minDistinctDiscoveries;
  if (d && (progress.distinctDiscoveries[d.regionKey] ?? 0) < d.count) return false;
  return true;
}

/** Regions open to this user: released in this build and unlocked by a claimed milestone (or open from the start). */
export function unlockedRegions(progress: StoryProgress, releases: readonly StoryRelease[]): RegionKey[] {
  return REGION_KEYS.filter((key) => {
    const region = REGIONS[key];
    if (!releases.includes(region.release)) return false;
    return region.unlockedBy === null || progress.claimedMilestones.includes(region.unlockedBy);
  });
}

/**
 * The next standard-flight milestone, if its prerequisites are met: the
 * first unclaimed milestone in story order. Deterministic: same progress,
 * same answer, whatever the date. Missed days change nothing.
 */
export function milestoneDue(progress: StoryProgress, releases: readonly StoryRelease[]): StoryMilestone | null {
  for (const m of STORY_MILESTONES) {
    if (progress.claimedMilestones.includes(m)) continue;
    const spec = MILESTONES[m];
    if (spec.flightKind !== "standard" || !releases.includes(spec.release)) return null;
    return prerequisitesMet(spec.requires, progress) ? m : null;
  }
  return null;
}

/** A template can be offered when released, published, enabled, old enough and its prerequisites are claimed. */
export function templateEligible(t: StoryTemplate, progress: StoryProgress, releases: readonly StoryRelease[]): boolean {
  return (
    releases.includes(t.release) &&
    t.editorialStatus === "published" &&
    t.enabled &&
    t.minGrowthStage <= progress.growthStage &&
    t.prerequisiteMilestones.every((m) => progress.claimedMilestones.includes(m))
  );
}

/**
 * Pick a repeatable story: never seen first, then least recently started,
 * then by id. No randomness (addendum: no paid randomness, avoid repeats
 * before exhaustion, then cycle gracefully).
 */
export function selectRepeatable(
  templates: readonly StoryTemplate[],
  regionKey: RegionKey,
  progress: StoryProgress,
  history: TemplateHistory,
  releases: readonly StoryRelease[],
): StoryTemplate | null {
  const eligible = templates.filter(
    (t) => t.kind === "repeatable" && t.regionKey === regionKey && templateEligible(t, progress, releases),
  );
  eligible.sort((a, b) => {
    const ha = history[a.templateId];
    const hb = history[b.templateId];
    const seenA = ha ? 1 : 0;
    const seenB = hb ? 1 : 0;
    if (seenA !== seenB) return seenA - seenB;
    if (ha && hb && ha.lastStartedAtUtc !== hb.lastStartedAtUtc) return Date.parse(ha.lastStartedAtUtc) - Date.parse(hb.lastStartedAtUtc);
    return a.templateId < b.templateId ? -1 : a.templateId > b.templateId ? 1 : 0;
  });
  return eligible[0] ?? null;
}

/** The newest published, enabled version of a template id. */
export function latestVersion(templates: readonly StoryTemplate[], templateId: StoryTemplateId): StoryTemplate | null {
  const versions = templates.filter((t) => t.templateId === templateId && t.editorialStatus === "published" && t.enabled);
  versions.sort((a, b) => b.version - a.version);
  return versions[0] ?? null;
}

export interface StartInput {
  kind: FlightKind;
  /** The destination the user picked; null lets the server choose. */
  requestedRegion: RegionKey | null;
  progress: StoryProgress;
  energy: number;
  hasActiveRun: boolean;
  standardFlightsStartedToday: number;
  templates: readonly StoryTemplate[];
  history: TemplateHistory;
  releases: readonly StoryRelease[];
}

export type StartDecision =
  | { ok: true; regionKey: RegionKey; template: StoryTemplate; flightClass: FlightClass; energyCost: number }
  | { ok: false; reason: FlightNotEligibleReason };

/**
 * Whether a flight can start, and which story it reserves. The order of the
 * checks is the order of the reasons the server reports.
 */
export function decideStart(input: StartInput): StartDecision {
  const { progress } = input;
  if (input.hasActiveRun) return { ok: false, reason: "active_flight" };
  if (input.kind === "intro") {
    if (progress.claimedMilestones.includes("intro_claimed")) return { ok: false, reason: "intro_already_claimed" };
    const template = latestVersion(input.templates, MILESTONES.intro_claimed.templateId);
    if (!template) return { ok: false, reason: "no_eligible_template" };
    return { ok: true, regionKey: "ark", template, flightClass: "intro", energyCost: 0 };
  }
  if (!progress.claimedMilestones.includes("intro_claimed")) return { ok: false, reason: "intro_not_claimed" };
  // A build with standard flights switched off refuses them; nothing is spent and no story is invented.
  if (!input.releases.includes(FLIGHT_KIND_RELEASE.standard)) return { ok: false, reason: "no_eligible_template" };
  if (input.standardFlightsStartedToday >= STANDARD_FLIGHTS_PER_LOCAL_DAY) return { ok: false, reason: "flown_today" };
  if (input.energy < STANDARD_FLIGHT_ENERGY_COST) return { ok: false, reason: "energy_low" };
  const flightClass: FlightClass = progress.completedStandardFlights < EARLY_FLIGHTS_BEFORE_STANDARD ? "early" : "standard";
  const due = milestoneDue(progress, input.releases);
  if (due) {
    // A due milestone is the only destination, so the beat always happens.
    const spec = MILESTONES[due];
    if (input.requestedRegion && input.requestedRegion !== spec.regionKey) return { ok: false, reason: "region_locked" };
    const template = latestVersion(input.templates, spec.templateId);
    if (template) return { ok: true, regionKey: spec.regionKey, template, flightClass, energyCost: STANDARD_FLIGHT_ENERGY_COST };
  }
  const open = unlockedRegions(progress, input.releases);
  const regionKey = input.requestedRegion ?? open[open.length - 1];
  if (!open.includes(regionKey)) return { ok: false, reason: "region_locked" };
  const template = selectRepeatable(input.templates, regionKey, progress, input.history, input.releases);
  if (!template) return { ok: false, reason: "no_eligible_template" };
  return { ok: true, regionKey, template, flightClass, energyCost: STANDARD_FLIGHT_ENERGY_COST };
}

/** Is a set of trait deltas within bounds? */
export function traitDeltasValid(deltas: Readonly<Partial<Record<PersonalityTrait, number>>>): boolean {
  const entries = Object.entries(deltas);
  if (entries.length > TRAIT_DELTAS_PER_CHOICE_MAX) return false;
  return entries.every(
    ([trait, delta]) =>
      (PERSONALITY_TRAITS as readonly string[]).includes(trait) &&
      Number.isInteger(delta) &&
      (delta as number) >= 0 &&
      (delta as number) <= TRAIT_DELTA_MAX,
  );
}

/**
 * Release rules a template must meet. Every template: at most 3 choices,
 * with bounded deltas. Release 1 (D-019): no personality, so trait deltas are
 * omitted or zero (the app also skips the choice step in Release 1).
 */
export function storyTemplateFitsRelease(t: StoryTemplate): boolean {
  if (t.choices.length > 3) return false;
  if (!t.choices.every((c) => traitDeltasValid(c.traitDeltas))) return false;
  if (t.release === "R1") {
    return t.choices.every((c) => Object.values(c.traitDeltas).every((d) => d === 0));
  }
  return true;
}
