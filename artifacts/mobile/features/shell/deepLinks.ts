/**
 * Incoming links (navigation contract §3.5), wired into expo-router through
 * `app/+native-intent.tsx`. The decision is `planIncomingLink` in
 * lib/incomingLink.ts (pure and tested against the exact URLs installed
 * builds emit); this module keeps the state it needs and acts on it:
 * - an alarm link starts the alarm session and opens the ringing screen now,
 *   above any gate;
 * - a link that has to wait for a gate or the alarm is kept as the one
 *   pending link (the newest wins), and the root layout opens it later;
 * - anything invalid opens Home.
 */
import type { RootLayerDecision } from "@/lib/contracts/navigation";
import { devScreenPath, planIncomingLink } from "@/lib/incomingLink";

import { beginAlarmRinging } from "./alarmSession";

export { LEGACY_RINGING_PATH, hrefForScreen } from "@/lib/incomingLink";

/** Until the root layout reports, links wait as if a gate were up (a cold start is still loading). */
let rootDecision: RootLayerDecision = { layer: "gate", gate: "loading" };
let pendingHref: string | null = null;

/** Called by the root layout whenever its `resolveRootLayer` decision changes. */
export function reportRootDecision(decision: RootLayerDecision) {
  rootDecision = decision;
}

/** The link waiting for the gate or the alarm to clear, taken once. */
export function takePendingLink(): string | null {
  const href = pendingHref;
  pendingHref = null;
  return href;
}

/** Where an incoming URL goes now. */
export function routeIncomingUrl(url: string): string {
  // Dev builds only: biblewake://dev/rive, /dev/companion, /dev/ui-kit for device checks.
  if (__DEV__) {
    const dev = devScreenPath(url);
    if (dev) return dev;
  }
  const plan = planIncomingLink(url, rootDecision);
  switch (plan.kind) {
    case "alarm":
      beginAlarmRinging(plan.params);
      return plan.href;
    case "open":
      return plan.href;
    case "pending":
      pendingHref = plan.href;
      return "/";
    case "home":
      return "/";
  }
}
