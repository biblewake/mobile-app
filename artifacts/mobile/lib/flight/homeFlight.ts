/**
 * Flights on Home (BW-G2-06): which flight chip Home shows, what the companion
 * is doing, and the requests for starting and claiming a flight.
 *
 * Pure and dependency-free (contract imports only), so node --test covers it.
 * The server decides every flight rule (flight contract §5.3–5.4); the client
 * only chooses what to show from the server's answer and server time:
 * - `HomeState` is the planned result of A1's read-only `get_home_state()` RPC.
 *   Until it ships, Home builds it from the last settlement response.
 * - Server time is estimated as the server's `serverNowUtc` plus the time
 *   elapsed on the device since it was received, never from the device's
 *   absolute clock, so a device clock running ahead can't land the dove early.
 */
import type { CompanionActivity } from "../contracts/companion.ts";
import type { ActivitySessionId, InstallationId } from "../contracts/ids.ts";
import { runState, type FlightKind, type FlightNotEligibleReason, type FlightRun, type UtcInstant } from "../contracts/flight.ts";
import {
  SETTLEMENT_SCHEMA_VERSION,
  type AdventureStepRequest,
  type SettledResponse,
} from "../contracts/reward-settlement.ts";

/** Planned `get_home_state()` result (A1, BW-G2-01): everything Home needs in one read. */
export interface HomeState {
  serverNowUtc: UtcInstant;
  energy: number;
  energyCap: number;
  /** The unclaimed run, `in_progress` or `ready` (at most one, flight contract §5.3 rule 1). */
  activeRun: FlightRun | null;
  /**
   * The server's dry run of `decideStart` for the next flight: the intro until it is
   * claimed, then a standard flight. `ok: false` carries the first rule that failed.
   */
  nextStart: { ok: true; kind: FlightKind } | { ok: false; reason: FlightNotEligibleReason };
}

/** A HomeState as received, with the device's monotonic-ish clock at that moment. */
export interface HomeSnapshot {
  home: HomeState;
  receivedAtDeviceMs: number;
}

export type FlightChip =
  | { kind: "building"; energy: number; energyCap: number }
  | { kind: "ready"; flightKind: FlightKind }
  | { kind: "inFlight"; adventureRunId: string; returnsAtUtc: UtcInstant }
  | { kind: "back"; adventureRunId: string }
  | { kind: "flownToday"; energy: number; energyCap: number };

/** Server time now, from the snapshot plus device time elapsed since it arrived. */
export function serverNowAt(snapshot: HomeSnapshot, deviceNowMs: number): UtcInstant {
  const elapsed = Math.max(0, deviceNowMs - snapshot.receivedAtDeviceMs);
  return new Date(Date.parse(snapshot.home.serverNowUtc) + elapsed).toISOString();
}

/** The flight chip for this state at this server time (design direction v2 §4.7, flight contract §5.1). */
export function deriveFlightChip(home: HomeState, serverNowUtc: UtcInstant): FlightChip {
  const run = home.activeRun;
  if (run && run.claimedAtUtc === null) {
    return runState(run, serverNowUtc) === "in_progress"
      ? { kind: "inFlight", adventureRunId: run.adventureRunId, returnsAtUtc: run.returnsAtUtc }
      : { kind: "back", adventureRunId: run.adventureRunId };
  }
  if (home.nextStart.ok) return { kind: "ready", flightKind: home.nextStart.kind };
  if (home.nextStart.reason === "flown_today") {
    return { kind: "flownToday", energy: home.energy, energyCap: home.energyCap };
  }
  // energy_low, and any rule the user can't act on right now: keep filling readiness.
  return { kind: "building", energy: home.energy, energyCap: home.energyCap };
}

/** What the companion is doing for each chip (flight contract §5.1). */
export function companionActivityForChip(chip: FlightChip): CompanionActivity {
  switch (chip.kind) {
    case "ready":
      return "ready";
    case "inFlight":
      return "away";
    default:
      return "resting";
  }
}

/**
 * The landing (`adventure_returned`, which fires returnHome) plays once per run,
 * even if the app was closed for the whole flight: when Home first sees a run
 * as `back` and hasn't stored its id.
 */
export function landingDue(chip: FlightChip, landedRunIds: readonly string[]): boolean {
  return chip.kind === "back" && !landedRunIds.includes(chip.adventureRunId);
}

/** Store a landed run id, newest first, keeping the list short. */
export function rememberLanded(landedRunIds: readonly string[], adventureRunId: string, max = 20): string[] {
  return [adventureRunId, ...landedRunIds.filter((id) => id !== adventureRunId)].slice(0, max);
}

/**
 * Home's state after a settled flight step, until the next `get_home_state()`:
 * the run, energy and server time come from the response.
 */
export function homeAfterSettledStep(home: HomeState, response: SettledResponse): HomeState {
  const run = response.adventure?.run ?? null;
  const active = run && run.claimedAtUtc === null ? run : null;
  return {
    ...home,
    serverNowUtc: response.settledAtUtc,
    energy: response.balances.energy,
    energyCap: response.balances.energyCap,
    activeRun: active,
    // While a run is unclaimed no flight can start (rule 1). After a claim the next
    // start is only known from the server: show readiness until Home re-reads.
    nextStart: active ? { ok: false, reason: "active_flight" } : { ok: false, reason: "energy_low" },
  };
}

export interface AdventureStepInput {
  step: "start" | "claim";
  kind: FlightKind;
  adventureRunId: string;
  activitySessionId: ActivitySessionId;
  installationId: InstallationId;
  deviceTimeZone: string;
  appVersion: string;
  /** Device clock (ISO UTC) when the user tapped. Corrected for skew by the server. */
  nowUtc: UtcInstant;
}

/** The `settle_adventure_step` body (settlement contract 1.1.0). Release 1: no region pick, no choices. */
export function adventureStepRequest(input: AdventureStepInput): AdventureStepRequest {
  return {
    schemaVersion: SETTLEMENT_SCHEMA_VERSION,
    activityType: "adventure_step",
    activitySessionId: input.activitySessionId,
    installationId: input.installationId,
    startedAtUtc: input.nowUtc,
    completedAtUtc: input.nowUtc,
    deviceTimeZone: input.deviceTimeZone,
    clientCreatedAtUtc: input.nowUtc,
    clientSentAtUtc: input.nowUtc,
    appVersion: input.appVersion,
    adventureRunId: input.adventureRunId,
    step: input.step,
    adventureKind: input.kind,
    regionKey: null,
    choiceId: null,
  };
}
