/**
 * The companion's one shared store (no provider: every screen with a CompanionView reads the same
 * state). lib/companion/companionMachine applies every app event; each command (values, then at most
 * one trigger) goes to the mounted CompanionViews, and their output triggers come back here.
 */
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

interface CompanionStoreState {
  machine: CompanionMachineState;
  quietCelebrations: boolean;
}

let state: CompanionStoreState = {
  machine: initialCompanionState({ timeOfDay: timeOfDayForHour(new Date().getHours()) }),
  quietCelebrations: false,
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

/** Tests and the dev screen: start from a clean slate. */
export function resetCompanionStore(): void {
  setState({ machine: initialCompanionState({ timeOfDay: timeOfDayForHour(new Date().getHours()) }) });
}
