/**
 * Where an incoming URL goes (navigation contract §3.5), as a pure decision
 * so `incomingLink.test.mjs` can check the exact URLs installed builds emit.
 * `features/shell/deepLinks.ts` acts on it from `app/+native-intent.tsx`.
 *
 * SAFETY-CRITICAL: alarm links. Two forms must always reach the ringing
 * screen, with the alarm session started so the alarm layer is on top:
 * 1. The legacy form every installed Android build opens from AlarmService
 *    (`plugins/withBootReceiver.js`):
 *    `biblewake://alarm-ringing?alarmId=…&type=…&nativeOccurrence=true`
 *    It is not in the contract's route table, so it is recognised here,
 *    before `parseDeepLink`, and passed through with every param unchanged.
 * 2. The contract form (`alarm.ringing`), used by A3's native module:
 *    `biblewake://alarm/ringing?alarmId=…&occurrenceId=…&scheduledForUtc=…&kind=…`
 * Both open the legacy ringing screen until A3's new screen replaces it.
 */
import {
  URL_SCHEME,
  deepLinkTiming,
  parseDeepLink,
  screenById,
  type RootLayerDecision,
  type ScreenId,
} from "./contracts/navigation.ts";

/** The legacy ringing route (`app/alarm-ringing.tsx`), until A3's `app/alarm/ringing.tsx` takes over. */
export const LEGACY_RINGING_PATH = "/alarm-ringing";

export type IncomingLinkPlan =
  /** An alarm is ringing: start the alarm session with `params` and open `href` now, above any gate. */
  | { kind: "alarm"; href: string; params: Record<string, string> }
  /** Open `href` now. */
  | { kind: "open"; href: string }
  /** A gate or the alarm is up: stay where the app is (`/`) and open `href` when the app opens. */
  | { kind: "pending"; href: string }
  /** Invalid or unknown: Home. */
  | { kind: "home" };

function safeDecode(part: string): string | null {
  try {
    return decodeURIComponent(part.replace(/\+/g, " "));
  } catch {
    return null;
  }
}

/** Splits a URL or path into its path segments and raw query, ignoring the scheme and any fragment. */
function splitUrl(url: string): { segments: string[]; rawQuery: string } {
  let rest = url.trim();
  const schemeEnd = rest.indexOf("://");
  if (schemeEnd !== -1) rest = rest.slice(schemeEnd + 3);
  const hash = rest.indexOf("#");
  if (hash !== -1) rest = rest.slice(0, hash);
  const q = rest.indexOf("?");
  const path = q === -1 ? rest : rest.slice(0, q);
  return { segments: path.split("/").filter(Boolean), rawQuery: q === -1 ? "" : rest.slice(q + 1) };
}

function queryParams(rawQuery: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of rawQuery.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const key = safeDecode(eq === -1 ? pair : pair.slice(0, eq));
    const value = safeDecode(eq === -1 ? "" : pair.slice(eq + 1));
    if (key !== null && value !== null) out[key] = value;
  }
  return out;
}

function schemeOf(url: string): string | null {
  const end = url.trim().indexOf("://");
  return end === -1 ? null : url.trim().slice(0, end).toLowerCase();
}

/**
 * The legacy `alarm-ringing` link (host or first path segment), from any
 * installed build. Its params go to the ringing screen unchanged.
 */
export function legacyRingingLink(url: string): { href: string; params: Record<string, string> } | null {
  const scheme = schemeOf(url);
  if (scheme !== null && scheme !== URL_SCHEME) return null;
  const { segments, rawQuery } = splitUrl(url);
  if (segments.length !== 1 || segments[0] !== "alarm-ringing") return null;
  return {
    href: rawQuery ? `${LEGACY_RINGING_PATH}?${rawQuery}` : LEGACY_RINGING_PATH,
    params: queryParams(rawQuery),
  };
}

/**
 * The legacy ringing screen's params for a contract `alarm.ringing` link.
 * A contract ringing link comes from the native alarm, so it is a native
 * occurrence unless it is a test ring. The contract ids travel along.
 */
export function legacyParamsForContractRinging(params: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = { alarmId: params.alarmId };
  if (params.occurrenceId) out.occurrenceId = params.occurrenceId;
  if (params.scheduledForUtc) out.scheduledForUtc = params.scheduledForUtc;
  if (params.kind === "test") out.isTest = "true";
  else out.nativeOccurrence = "true";
  return out;
}

function toQuery(params: Readonly<Record<string, string>>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

/** The in-app href for a contract screen: its path with params filled in, the rest as a query. */
export function hrefForScreen(screen: ScreenId, params: Readonly<Record<string, string>>): string {
  if (screen === "alarm.ringing") {
    return `${LEGACY_RINGING_PATH}?${toQuery(legacyParamsForContractRinging(params))}`;
  }
  let path = screenById(screen).path;
  const query: Record<string, string> = {};
  for (const [name, value] of Object.entries(params)) {
    if (path.includes(`:${name}`)) path = path.replace(`:${name}`, encodeURIComponent(value));
    else query[name] = value;
  }
  const q = toQuery(query);
  return q ? `${path}?${q}` : path;
}

/** Development-only screens under app/dev/ (each redirects to Home outside __DEV__). */
export const DEV_SCREENS = ["rive", "companion", "ui-kit"] as const;

/**
 * `biblewake://dev/rive` (and the other DEV_SCREENS) as an in-app path, so a
 * tester can open them on a dev build by tapping a link. Not part of the
 * navigation contract: the caller uses it only when `__DEV__` is true, and
 * anything else returns null. Query strings and fragments are dropped.
 */
export function devScreenPath(url: string): string | null {
  const scheme = schemeOf(url);
  if (scheme !== null && scheme !== URL_SCHEME) return null;
  const { segments } = splitUrl(url);
  if (segments.length !== 2 || segments[0] !== "dev") return null;
  return (DEV_SCREENS as readonly string[]).includes(segments[1]) ? `/dev/${segments[1]}` : null;
}

/** What to do with an incoming URL, given the root layout's current decision. */
export function planIncomingLink(url: string, root: RootLayerDecision): IncomingLinkPlan {
  // 1. The legacy alarm link, before anything else can reject it.
  const legacy = legacyRingingLink(url);
  if (legacy) return { kind: "alarm", href: legacy.href, params: legacy.params };

  const parsed = parseDeepLink(url);
  if (!parsed.ok) return { kind: "home" };

  // 2. The contract alarm link.
  if (parsed.screen === "alarm.ringing") {
    const params = legacyParamsForContractRinging(parsed.params);
    return { kind: "alarm", href: `${LEGACY_RINGING_PATH}?${toQuery(params)}`, params };
  }

  // 3. Everything else opens now, or after the gate or the alarm.
  const href = hrefForScreen(parsed.screen, parsed.params);
  return deepLinkTiming(parsed.screen, root) === "openNow" ? { kind: "open", href } : { kind: "pending", href };
}
