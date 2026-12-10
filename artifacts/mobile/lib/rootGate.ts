/**
 * The root layout's gate plan, built on the navigation contract's gating rule
 * (`resolveRootLayer`, docs/contracts/navigation.md §3.4). BW-G2-03.
 *
 * Pure and dependency-free (type imports only), so `alarmStopPath.test.mjs`
 * and `rootGate.test.mjs` run it in Node with `resolveRootLayer` from the
 * contract. It replaces `resolveGateRedirect` and `shouldShowGateOverlay`,
 * which decided from the current route (`segments[0]`) and so could redirect
 * away from, or draw over, a ringing alarm.
 *
 * The order of authority:
 * 1. The alarm flow (from the alarm session store, fed by the alarm itself,
 *    never by the route). While it is `ringing` or `afterStop` the plan is
 *    always "show the alarm": no redirect, no overlay.
 * 2. Access. A gate redirects to its screen, or draws the loading view.
 * 3. The app.
 */
import type { AccessDestination } from "./access";
import type { AccessState, RootLayerDecision } from "./contracts/navigation";

/**
 * The first expo-router segment. The legacy routes are listed until their
 * Release 1 replacements land (the alarm one is A3's `alarm/ringing`).
 */
export type RootRoute =
  | "(tabs)"
  | "onboarding"
  | "paywall"
  | "alarm-ringing"
  | "alarm"
  | "dev"
  | (string & {})
  | undefined;

/** Where the gate sends the app. Only ever a gate screen or the tabs, never away from the alarm. */
export type GateRedirect = "/(tabs)" | "/onboarding" | "/paywall" | null;

/**
 * - `none`: draw nothing over the stack
 * - `loading`: the access check is running (or failed and can be retried):
 *   a full-screen loading view with a retry, never a blank screen
 * - `cover`: a plain cover while a gate redirect is on its way, so the tabs
 *   never flash before the paywall
 */
export type GateOverlay = "none" | "loading" | "cover";

export interface RootGatePlan {
  /** The alarm layer is showing: the root makes sure the ringing route is on top. */
  showAlarm: boolean;
  redirect: GateRedirect;
  overlay: GateOverlay;
}

/**
 * The access switch's decision (lib/access.ts `resolveAppAccess`) as the contract's
 * `AccessState`. Development builds skip the gates, as before. The legacy
 * onboarding includes sign-in, so there is no separate `signIn` gate yet.
 */
export function accessStateFor(destination: AccessDestination, devSkipGates: boolean): AccessState {
  if (devSkipGates) return "open";
  switch (destination) {
    case "loading":
      return "loading";
    case "onboarding":
      return "onboarding";
    case "paywall":
      return "paywall";
    case "tabs":
      return "open";
  }
}

const ALARM_ROUTES: readonly RootRoute[] = ["alarm-ringing", "alarm"];

/**
 * What the root layout does for a decision from `resolveRootLayer`. The
 * alarm layer short-circuits everything: whatever the access state, the
 * result has no redirect and no overlay.
 */
export function planRootGate({ decision, currentRoute }: {
  decision: RootLayerDecision;
  currentRoute: RootRoute;
}): RootGatePlan {
  if (decision.layer === "alarm") {
    return { showAlarm: true, redirect: null, overlay: "none" };
  }
  // Defence in depth: an alarm screen on top is never redirected or covered,
  // even in the instant before its session reaches the store.
  if (isAlarmRoute(currentRoute)) {
    return { showAlarm: false, redirect: null, overlay: "none" };
  }

  const inOnboarding = currentRoute === "onboarding";
  const inPaywall = currentRoute === "paywall";

  if (decision.layer === "app") {
    // Leaving a gate screen once access opens. Anything else (tabs, a
    // development screen) stays where it is.
    return { showAlarm: false, redirect: inOnboarding || inPaywall ? "/(tabs)" : null, overlay: "none" };
  }

  switch (decision.gate) {
    case "loading":
      return { showAlarm: false, redirect: null, overlay: "loading" };
    case "onboarding":
    case "signIn":
      return { showAlarm: false, redirect: inOnboarding ? null : "/onboarding", overlay: "none" };
    case "paywall":
      return inPaywall
        ? { showAlarm: false, redirect: null, overlay: "none" }
        : { showAlarm: false, redirect: "/paywall", overlay: "cover" };
  }
}

/** Whether a route is part of the alarm layer (the legacy screen or A3's new one). */
export function isAlarmRoute(route: RootRoute): boolean {
  return ALARM_ROUTES.includes(route);
}
