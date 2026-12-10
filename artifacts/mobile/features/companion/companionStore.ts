/**
 * The companion feature's one shared store (no provider: Home, the Next Step
 * card and any screen with a CompanionView read the same state).
 *
 * - The companion: lib/companion/companionMachine applies every app event;
 *   each command (values, then at most one trigger) goes to the mounted
 *   CompanionViews, and their output triggers come back here.
 * - Flights: the last HomeState from the server, plus the landed run ids
 *   (AsyncStorage), give the flight chip; start and claim go through `settle`.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  applyCompanionEvent,
  initialCompanionState,
  timeOfDayForHour,
  type CompanionCommand,
  type CompanionEventPayload,
  type CompanionMachineState,
} from "@/lib/companion/companionMachine";
import {
  COMPANION_OUTPUT_TIMEOUT_MS,
  type CompanionAppEvent,
  type CompanionOutputTrigger,
} from "@/lib/contracts/companion";
import type { FlightKind } from "@/lib/contracts/flight";
import type { SettleOutcome } from "@/features/settlement";
import type { ActivitySessionId } from "@/lib/contracts/ids";
import type { SettledResponse } from "@/lib/contracts/reward-settlement";
import {
  companionActivityForChip,
  deriveFlightChip,
  homeAfterSettledStep,
  landingDue,
  rememberLanded,
  serverNowAt,
  type FlightChip,
  type HomeSnapshot,
} from "@/lib/flight/homeFlight";
import { introCelebrates, introClaimDelayMs } from "@/lib/flight/introFlight";

import { loadHomeState, newActivitySessionId, settleAdventureStep } from "./sources";

interface CompanionStoreState {
  machine: CompanionMachineState;
  quietCelebrations: boolean;
  snapshot: HomeSnapshot | null;
  landedRunIds: readonly string[];
  flightPending: boolean;
}

const LANDED_KEY = "companion.landedRunIds";
const HOME_DAY_KEY = "companion.lastHomeLocalDate";

let state: CompanionStoreState = {
  machine: initialCompanionState({ timeOfDay: timeOfDayForHour(new Date().getHours()) }),
  quietCelebrations: false,
  snapshot: null,
  landedRunIds: [],
  flightPending: false,
};
const listeners = new Set<() => void>();
const commandListeners = new Set<(command: CompanionCommand) => void>();
const outputListeners = new Set<(output: CompanionOutputTrigger) => void>();

function setState(next: Partial<CompanionStoreState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const companionStore = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** CompanionViews receive each command: write values first, then fire the trigger. */
  onCommand(listener: (command: CompanionCommand) => void) {
    commandListeners.add(listener);
    return () => commandListeners.delete(listener);
  },
  /** A CompanionView reports an output trigger (arrivalDone, reactionDone). */
  emitOutput(output: CompanionOutputTrigger) {
    outputListeners.forEach((l) => l(output));
  },
  /** Whether any CompanionView is mounted to play commands (else outputs resolve at once). */
  hasViews: () => commandListeners.size > 0,
};

/** Send an app event (companion contract §5). Screens call this through useCompanionEvents. */
export function sendCompanionEvent<E extends CompanionAppEvent>(event: E, payload: CompanionEventPayload<E>): void {
  const step = applyCompanionEvent(state.machine, event, payload, {
    nowMs: Date.now(),
    quietCelebrations: state.quietCelebrations,
  });
  setState({ machine: step.state });
  if (step.command) {
    const command = step.command;
    commandListeners.forEach((l) => l(command));
  }
}

/**
 * Resolves when the output fires, or after COMPANION_OUTPUT_TIMEOUT_MS: the app
 * never waits on the companion without a timeout (contract §3.4).
 */
export function waitForCompanionOutput(output: CompanionOutputTrigger): Promise<"fired" | "timeout"> {
  return new Promise((resolve) => {
    // No dove on screen to play it: nothing to wait for (onboarding never stalls).
    if (!companionStore.hasViews()) {
      setTimeout(() => resolve("timeout"), 0);
      return;
    }
    const timer = setTimeout(() => {
      outputListeners.delete(listener);
      resolve("timeout");
    }, COMPANION_OUTPUT_TIMEOUT_MS);
    const listener = (fired: CompanionOutputTrigger) => {
      if (fired !== output) return;
      clearTimeout(timer);
      outputListeners.delete(listener);
      resolve("fired");
    };
    outputListeners.add(listener);
  });
}

export function setQuietCelebrations(quiet: boolean): void {
  setState({ quietCelebrations: quiet });
}

// ── Flights ─────────────────────────────────────────────────────────────────

export function currentFlightChip(nowDeviceMs = Date.now()): FlightChip | null {
  const { snapshot } = state;
  return snapshot ? deriveFlightChip(snapshot.home, serverNowAt(snapshot, nowDeviceMs)) : null;
}

let landedLoaded: Promise<void> | null = null;
function loadLanded(): Promise<void> {
  landedLoaded ??= AsyncStorage.getItem(LANDED_KEY)
    .then((raw) => {
      const ids = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(ids)) setState({ landedRunIds: ids.filter((id): id is string => typeof id === "string") });
    })
    .catch(() => undefined);
  return landedLoaded;
}

/**
 * Home is on screen: tell the companion what it's doing (home_shown), and play
 * the landing once if a flight came back since it was last seen.
 */
/** A landing waits for a take-off still playing (returnHome is lower priority and would be dropped). */
const TAKE_OFF_SETTLE_MS = 2500;
let takeOffAtMs = 0;
let landingTimer: ReturnType<typeof setTimeout> | null = null;

export async function syncHomeCompanion(): Promise<void> {
  await loadLanded();
  const chip = currentFlightChip();
  const sinceTakeOff = Date.now() - takeOffAtMs;
  if (chip?.kind === "back" && sinceTakeOff < TAKE_OFF_SETTLE_MS) {
    if (landingTimer) clearTimeout(landingTimer);
    landingTimer = setTimeout(() => {
      landingTimer = null;
      void syncHomeCompanion();
    }, TAKE_OFF_SETTLE_MS - sinceTakeOff);
    return;
  }
  const timeOfDay = timeOfDayForHour(new Date().getHours());
  if (chip && landingDue(chip, state.landedRunIds) && chip.kind === "back") {
    const landed = rememberLanded(state.landedRunIds, chip.adventureRunId);
    setState({ landedRunIds: landed });
    void AsyncStorage.setItem(LANDED_KEY, JSON.stringify(landed)).catch(() => undefined);
    sendCompanionEvent("time_of_day_changed", { timeOfDay });
    sendCompanionEvent("adventure_returned", undefined);
    return;
  }
  const activity = chip ? companionActivityForChip(chip) : "resting";
  sendCompanionEvent("home_shown", { activity, timeOfDay });
  await greetIfFirstHomeToday();
}

/** The first Home of a new local date: the dove greets (first_home_today, once a day). */
async function greetIfFirstHomeToday(): Promise<void> {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  try {
    if ((await AsyncStorage.getItem(HOME_DAY_KEY)) === today) return;
    await AsyncStorage.setItem(HOME_DAY_KEY, today);
  } catch {
    return;
  }
  sendCompanionEvent("first_home_today", undefined);
}

export async function refreshHomeState(): Promise<void> {
  const home = await loadHomeState();
  if (home) setState({ snapshot: { home, receivedAtDeviceMs: Date.now() } });
  await syncHomeCompanion();
}

/**
 * A flight step's outcome. `pending` means the request is saved and settles
 * later (offline): nothing moves until the server answers (rule 6).
 */
export type FlightStepResult =
  | { ok: true; response: SettledResponse; firstDelivery: boolean }
  | { ok: false; outcome: SettleOutcome | null };

async function adventureStep(step: "start" | "claim", kind: FlightKind, adventureRunId: string): Promise<FlightStepResult> {
  const { snapshot } = state;
  if (!snapshot || state.flightPending) return { ok: false, outcome: null };
  setState({ flightPending: true });
  try {
    const now = new Date().toISOString();
    const outcome = await settleAdventureStep({
      activitySessionId: newActivitySessionId() as ActivitySessionId,
      startedAtUtc: now,
      completedAtUtc: now,
      adventureRunId,
      step,
      adventureKind: kind,
      regionKey: null,
      choiceId: null,
    });
    if (outcome.status !== "settled") return { ok: false, outcome };
    setState({
      snapshot: { home: homeAfterSettledStep(snapshot.home, outcome.response), receivedAtDeviceMs: Date.now() },
    });
    return { ok: true, response: outcome.response, firstDelivery: outcome.firstDelivery };
  } finally {
    setState({ flightPending: false });
  }
}

/** "Let the dove fly": the take-off plays only once the start has settled (rule 6). */
export async function startFlight(): Promise<FlightStepResult> {
  const chip = currentFlightChip();
  if (!chip || chip.kind !== "ready") return { ok: false, outcome: null };
  const result = await adventureStep("start", chip.flightKind, newActivitySessionId());
  if (result.ok) {
    takeOffAtMs = Date.now();
    sendCompanionEvent("adventure_started", undefined);
  }
  return result;
}

/** Claim the returned flight (the return screen, BW-G2-06 part 3). */
export async function claimFlight(): Promise<FlightStepResult> {
  const run = state.snapshot?.home.activeRun;
  if (!run) return { ok: false, outcome: null };
  return adventureStep("claim", run.kind, run.adventureRunId);
}

// ── The intro flight (onboarding) ───────────────────────────────────────────

/**
 * The intro flight's start and claim, in the background (flight contract §7): the
 * screen plays its beats from the fixture without waiting. Resolves with the claim's
 * session id when the claim settled with `intro_claimed` (first delivery): the screen
 * then plays the celebration at the keepsake (rule 6: never before settlement).
 * Offline, the start stays queued and settles later; the claim then happens from
 * Home's `back` chip and the return screen. Never throws.
 */
export async function settleIntroFlightInBackground(): Promise<{ celebrate: ActivitySessionId | null }> {
  const none = { celebrate: null };
  try {
    const now = () => new Date().toISOString();
    const adventureRunId = newActivitySessionId();
    const startedAtUtc = now();
    const start = await settleAdventureStep({
      activitySessionId: newActivitySessionId() as ActivitySessionId,
      startedAtUtc,
      completedAtUtc: startedAtUtc,
      adventureRunId,
      step: "start",
      adventureKind: "intro",
      regionKey: null,
      choiceId: null,
    });
    if (start.status !== "settled") return none;
    await new Promise((r) => setTimeout(r, introClaimDelayMs(start.response)));
    const claimId = newActivitySessionId() as ActivitySessionId;
    const claimedAtUtc = now();
    const claim = await settleAdventureStep({
      activitySessionId: claimId,
      startedAtUtc: claimedAtUtc,
      completedAtUtc: claimedAtUtc,
      adventureRunId,
      step: "claim",
      adventureKind: "intro",
      regionKey: null,
      choiceId: null,
    });
    if (claim.status !== "settled") return none;
    const { snapshot } = state;
    if (snapshot) {
      setState({ snapshot: { home: homeAfterSettledStep(snapshot.home, claim.response), receivedAtDeviceMs: Date.now() } });
    }
    return { celebrate: introCelebrates(claim) ? claimId : null };
  } catch {
    // Settlement errors are the queue's to retry; the intro screen never shows them.
    return none;
  }
}

/** Tests and the dev screen: start from a clean slate. */
export function resetCompanionStore(): void {
  landedLoaded = null;
  takeOffAtMs = 0;
  if (landingTimer) clearTimeout(landingTimer);
  landingTimer = null;
  setState({
    machine: initialCompanionState({ timeOfDay: timeOfDayForHour(new Date().getHours()) }),
    snapshot: null,
    landedRunIds: [],
    flightPending: false,
  });
}
