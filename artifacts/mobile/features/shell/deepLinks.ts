/**
 * Incoming links (navigation contract §3.5), wired into expo-router through
 * `app/+native-intent.tsx`.
 *
 * Every URL goes through `parseDeepLink`: anything invalid lands on Home.
 * `deepLinkTiming` decides when a valid link opens: the alarm layer at once,
 * anything else straight away only when the app is open; while a gate or the
 * alarm is up, the link waits (one pending link, the newest wins) and the root
 * layout opens it when the app layer returns.
 */
import {
  deepLinkTiming,
  parseDeepLink,
  screenById,
  type RootLayerDecision,
  type ScreenId,
} from "@/lib/contracts/navigation";

import { beginAlarmRinging } from "./alarmSession";

/** The legacy ringing route, until A3's `app/alarm/ringing.tsx` lands. */
export const LEGACY_RINGING_PATH = "/alarm-ringing";

/** The route params the legacy ringing screen reads, from a contract ringing link. */
export function legacyRingingParams(params: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = { alarmId: params.alarmId };
  if (params.kind === "test") out.isTest = "true";
  return out;
}

/** The in-app href for a parsed screen: the contract path with its params filled in. */
export function hrefForScreen(screen: ScreenId, params: Readonly<Record<string, string>>): string {
  if (screen === "alarm.ringing") {
    const query = new URLSearchParams(legacyRingingParams(params)).toString();
    return `${LEGACY_RINGING_PATH}?${query}`;
  }
  const spec = screenById(screen);
  let path = spec.path;
  const query: string[] = [];
  for (const [name, value] of Object.entries(params)) {
    if (path.includes(`:${name}`)) path = path.replace(`:${name}`, encodeURIComponent(value));
    else query.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  }
  return query.length ? `${path}?${query.join("&")}` : path;
}

// ── Root decision and the one pending link ──────────────────────────────────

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

/**
 * Where an incoming URL goes now. A ringing link starts the alarm session
 * (the alarm layer outranks every gate); a link that has to wait is kept as
 * the pending link, and the app stays where the gate puts it.
 */
export function routeIncomingUrl(url: string): string {
  const parsed = parseDeepLink(url);
  if (!parsed.ok) return "/";
  if (parsed.screen === "alarm.ringing") {
    beginAlarmRinging(legacyRingingParams(parsed.params));
    return hrefForScreen(parsed.screen, parsed.params);
  }
  const href = hrefForScreen(parsed.screen, parsed.params);
  if (deepLinkTiming(parsed.screen, rootDecision) === "openNow") return href;
  pendingHref = href;
  return "/";
}
