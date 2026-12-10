/**
 * The companion's app-side state machine (BW-G2-06): turns the contract's app
 * events into view model writes and one trigger, the way CompanionView sends
 * them to Rive (companion contract 2.0.2, §4 and §5).
 *
 * Pure and dependency-free (contract imports only), so node --test covers it.
 * Rive itself decides priority, away gating and timing; this layer only adds
 * the app-side rules the .riv can't know:
 * - once per settlement: a settled activity reacts at most once, keyed by its
 *   activitySessionId, so a retry or a re-render never replays a celebration
 * - Celebrations = quiet: a milestone celebration becomes a plain cheer
 * - taps are throttled to one per COMPANION_TAP_THROTTLE_MS
 * - activity_settlement_pending never moves the companion (rule 6)
 */
import {
  COMPANION_ASSET,
  COMPANION_DEFAULT_VALUES,
  COMPANION_EVENT_TABLE,
  COMPANION_PERSISTENT_STATE_RULES,
  COMPANION_TIME_OF_DAY_START_HOUR,
  COMPANION_TIMES_OF_DAY,
  type CompanionActivity,
  type CompanionAppEvent,
  type CompanionGrowthStage,
  type CompanionInputTrigger,
  type CompanionPersistentState,
  type CompanionSettlementReaction,
  type CompanionTimeOfDay,
  type CompanionValues,
} from "../contracts/companion.ts";

/** Companion contract §5: "Taps are throttled to one companion_tapped per 1.5 s". */
export const COMPANION_TAP_THROTTLE_MS = 1500;

/** How many settled activity sessions are remembered for the once-per-settlement rule. */
export const COMPANION_SEEN_SESSIONS_MAX = 50;

/** The payload each event carries; events not listed carry none. */
export interface CompanionEventPayloads {
  home_shown: { activity: CompanionActivity; timeOfDay: CompanionTimeOfDay };
  time_of_day_changed: { timeOfDay: CompanionTimeOfDay };
  reduced_motion_changed: { reducedMotion: boolean };
  growth_stage_changed: { growthStage: CompanionGrowthStage };
  activity_settled: CompanionSettlementReaction;
  activity_settled_milestone: CompanionSettlementReaction;
}
export type CompanionEventPayload<E extends CompanionAppEvent> = E extends keyof CompanionEventPayloads
  ? CompanionEventPayloads[E]
  : undefined;

export interface CompanionMachineState {
  values: CompanionValues;
  /** Most recent first, at most COMPANION_SEEN_SESSIONS_MAX. */
  seenSessions: readonly string[];
  lastTapAtMs: number | null;
}

/** What CompanionView sends to Rive: write every value, then fire the trigger (if any). */
export interface CompanionCommand {
  values: CompanionValues;
  fire: CompanionInputTrigger | null;
}

export type CompanionSkipReason = "duplicate_settlement" | "throttled" | "pending";

export interface CompanionStep {
  state: CompanionMachineState;
  /** Null when the event changes nothing. */
  command: CompanionCommand | null;
  skipped?: CompanionSkipReason;
}

export interface CompanionStepOptions {
  nowMs: number;
  /** The in-app Celebrations = quiet setting. */
  quietCelebrations: boolean;
}

export function initialCompanionState(values: Partial<CompanionValues> = {}): CompanionMachineState {
  return { values: { ...COMPANION_DEFAULT_VALUES, ...values }, seenSessions: [], lastTapAtMs: null };
}

const PAYLOAD_KEYS = ["activity", "timeOfDay", "growthStage", "reducedMotion"] as const;

export function applyCompanionEvent<E extends CompanionAppEvent>(
  state: CompanionMachineState,
  event: E,
  payload: CompanionEventPayload<E>,
  { nowMs, quietCelebrations }: CompanionStepOptions,
): CompanionStep {
  let name: CompanionAppEvent = event;
  let next: CompanionMachineState = state;

  if (name === "activity_settlement_pending") return { state, command: null, skipped: "pending" };

  if (name === "activity_settled" || name === "activity_settled_milestone") {
    const reaction = payload as CompanionSettlementReaction;
    if (state.seenSessions.includes(reaction.activitySessionId)) {
      return { state, command: null, skipped: "duplicate_settlement" };
    }
    next = {
      ...next,
      seenSessions: [reaction.activitySessionId, ...state.seenSessions].slice(0, COMPANION_SEEN_SESSIONS_MAX),
    };
    if (name === "activity_settled_milestone" && quietCelebrations) name = "activity_settled";
  }

  if (name === "companion_tapped") {
    if (state.lastTapAtMs !== null && nowMs - state.lastTapAtMs < COMPANION_TAP_THROTTLE_MS) {
      return { state, command: null, skipped: "throttled" };
    }
    next = { ...next, lastTapAtMs: nowMs };
  }

  const mapping = COMPANION_EVENT_TABLE[name];
  const values: CompanionValues = { ...next.values };
  for (const key of PAYLOAD_KEYS) {
    const write = mapping.set[key];
    if (write === undefined) continue;
    const value = write === "$payload" ? (payload as Record<string, unknown> | undefined)?.[key] : write;
    if (value === undefined) throw new Error(`${name}: payload is missing ${key}`);
    (values as Record<string, unknown>)[key] = value;
  }
  next = { ...next, values };

  const changed = PAYLOAD_KEYS.some((k) => values[k] !== state.values[k]);
  if (!changed && mapping.fire === null) return { state: next, command: null };
  return { state: next, command: { values, fire: mapping.fire } };
}

/** The persistent state the .riv settles in for these values (contract §3.6, rule 1). */
export function companionPersistentState(values: Pick<CompanionValues, "activity" | "timeOfDay">): CompanionPersistentState {
  const rule = COMPANION_PERSISTENT_STATE_RULES.find((r) =>
    Object.entries(r.when).every(([k, v]) => values[k as "activity" | "timeOfDay"] === v),
  );
  return rule ? rule.state : "idle";
}

/** The still shown when Rive can't render; null means draw nothing (`away`). */
export function companionFallbackImage(values: Pick<CompanionValues, "activity" | "timeOfDay">): string | null {
  return COMPANION_ASSET.fallbackImages[companionPersistentState(values)];
}

const BANDS_BY_START = [...COMPANION_TIMES_OF_DAY].sort(
  (a, b) => COMPANION_TIME_OF_DAY_START_HOUR[a] - COMPANION_TIME_OF_DAY_START_HOUR[b],
);

/** The time-of-day band for a local hour (0–23). Bands run until the next one starts. */
export function timeOfDayForHour(hour: number): CompanionTimeOfDay {
  let band = BANDS_BY_START[BANDS_BY_START.length - 1]; // before the first start hour: the last band (night)
  for (const b of BANDS_BY_START) if (hour >= COMPANION_TIME_OF_DAY_START_HOUR[b]) band = b;
  return band;
}

/** Milliseconds from `local` until the next band starts, for re-sending time_of_day_changed. */
export function msUntilNextBand(local: Date): number {
  const hour = local.getHours();
  const starts = BANDS_BY_START.map((b) => COMPANION_TIME_OF_DAY_START_HOUR[b]);
  const nextHour = starts.find((h) => h > hour);
  const next = new Date(local);
  if (nextHour === undefined) {
    next.setDate(next.getDate() + 1);
    next.setHours(starts[0], 0, 0, 0);
  } else {
    next.setHours(nextHour, 0, 0, 0);
  }
  return Math.max(0, next.getTime() - local.getTime());
}
