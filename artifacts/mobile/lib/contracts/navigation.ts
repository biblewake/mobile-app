/**
 * Navigation and deep-link contract (BW-G1-03).
 *
 * Human-readable contract: docs/contracts/navigation.md.
 *
 * Plain types, constants and dependency-free pure functions only. The route
 * table is the plan for the G2 expo-router layout; `resolveRootLayer` is the
 * gating rule the G2 root layout must call; `parseDeepLink` is how every
 * incoming link (notification, AlarmKit payload, URL) becomes a screen.
 */

import type { AlarmOccurrenceKind } from "./ids";

export const NAVIGATION_CONTRACT_VERSION = "3.4.0" as const;
export const NAVIGATION_CONTRACT_STATUS: "draft" | "frozen" = "draft";

/** Custom URL scheme from app.json (`expo.scheme`). */
export const URL_SCHEME = "biblewake" as const;

// ── ID formats used in links ────────────────────────────────────────────────
//
// The formats are defined by the IDs contract (docs/contracts/ids.md, ids.ts).
// ids.ts asks other contracts to import it with `import type` only, so Node's
// type stripping never resolves a value import; the patterns are therefore
// copied here and navigation.test.mjs checks they are identical to ids.ts.

export const LINK_ID_PATTERNS = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  unitSlug: /^unit-\d{2}$/,
  passageSlug: /^(?:[1-3][a-z]{2}|[a-z]{3})-\d{1,3}-\d{1,3}(?:-\d{1,3}(?:-\d{1,3})?)?$/,
  scheduledForUtc:
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:00Z$/,
  slugMaxLength: 64,
} as const;

const P = LINK_ID_PATTERNS;

/** What a route parameter holds. There is deliberately no user-id kind. */
export type ParamKind =
  | "uuid"
  | "scheduledForUtc"
  | "pathwaySlug"
  | "unitSlug"
  | "passageSlug"
  | "contentSlug"
  | "occurrenceKind";

/** Same values as `ALARM_OCCURRENCE_KINDS` in ids.ts (checked by the test). */
export const OCCURRENCE_KINDS = ["scheduled", "test"] as const satisfies readonly AlarmOccurrenceKind[];

const PARAM_PATTERNS: Readonly<Record<ParamKind, (value: string) => boolean>> = {
  uuid: (v) => P.uuid.test(v),
  scheduledForUtc: (v) => P.scheduledForUtc.test(v),
  pathwaySlug: (v) => v.length <= P.slugMaxLength && P.slug.test(v),
  unitSlug: (v) => P.unitSlug.test(v),
  passageSlug: (v) => P.passageSlug.test(v),
  contentSlug: (v) => v.length <= P.slugMaxLength && P.slug.test(v),
  occurrenceKind: (v) => (OCCURRENCE_KINDS as readonly string[]).includes(v),
};

export function isValidParam(kind: ParamKind, value: string): boolean {
  return PARAM_PATTERNS[kind](value);
}

// ── Screens ─────────────────────────────────────────────────────────────────

/**
 * Layers, top to bottom. A higher layer is never covered by a lower one.
 * - `alarm`: the ringing screen and the recital that follows it
 * - `gate`: loading, onboarding, sign-in, paywall
 * - `activity`: full-screen lesson, review, recital, confession, results
 * - `tabs`: the five tabs, Me, and the screens pushed inside them
 */
export const LAYERS = ["alarm", "gate", "activity", "tabs"] as const;
export type Layer = (typeof LAYERS)[number];

export type Presentation = "tab" | "push" | "modal" | "fullScreenModal" | "sheet";

export type ScreenId =
  // alarm layer
  | "alarm.ringing"
  | "alarm.recital"
  // gate layer
  | "onboarding.welcome"
  | "onboarding.pillars"
  | "onboarding.meetCompanion"
  | "onboarding.nameCompanion"
  | "onboarding.yourName"
  | "onboarding.firstLesson"
  | "onboarding.firstConfession"
  | "onboarding.results"
  | "onboarding.introFlight"
  | "onboarding.alarm"
  | "onboarding.alarmPermission"
  | "onboarding.notifications"
  | "auth.signIn"
  | "auth.callback"
  | "paywall"
  // activity layer
  | "activity.lesson"
  | "activity.review"
  | "activity.recital"
  | "activity.confession"
  | "activity.results"
  | "activity.wakeResult"
  | "streak.today"
  // tabs layer
  | "tabs.home"
  | "tabs.memorize"
  | "memorize.branches"
  | "memorize.library"
  | "memorize.passage"
  | "memorize.unit"
  | "tabs.confess"
  | "confess.saved"
  | "confess.item"
  | "confess.themes"
  | "confess.theme"
  | "confess.focus"
  | "tabs.alarms"
  | "alarms.new"
  | "alarms.edit"
  | "alarms.missed"
  | "tabs.flock"
  | "me.hub"
  | "me.goals"
  | "me.progress"
  | "me.journal"
  | "me.settings"
  | "me.alarmHelp";

export interface ParamSpec {
  kind: ParamKind;
  required: boolean;
}

export interface ScreenSpec {
  id: ScreenId;
  layer: Layer;
  /** Planned expo-router file, relative to `artifacts/mobile/app/`. */
  file: string;
  /** URL path. `:name` segments are path params. */
  path: string;
  /** Path params (`:name` in `path`) and query params, by name. */
  params: Readonly<Record<string, ParamSpec>>;
  presentation: Presentation;
  /** Whether an incoming link may open this screen directly. */
  deepLink: boolean;
  /** i18n key of the screen title / accessibility label (D-009). */
  titleKey: string;
}

const NO_PARAMS: Readonly<Record<string, ParamSpec>> = {};
const CONTENT_PARAMS: Readonly<Record<string, ParamSpec>> = {
  pathway: { kind: "pathwaySlug", required: true },
  unit: { kind: "unitSlug", required: true },
  passage: { kind: "passageSlug", required: true },
};

function onboarding(
  id: ScreenId,
  step: string,
  key: string,
): ScreenSpec {
  return {
    id,
    layer: "gate",
    file: `onboarding/${step}.tsx`,
    path: `/onboarding/${step}`,
    params: NO_PARAMS,
    presentation: "push",
    deepLink: false,
    titleKey: `nav.onboarding.${key}`,
  };
}

/** Every Release 1 screen, in the order the root layout declares them. */
export const SCREENS: readonly ScreenSpec[] = [
  // ── alarm layer: above everything ──
  {
    id: "alarm.ringing",
    layer: "alarm",
    file: "alarm/ringing.tsx",
    path: "/alarm/ringing",
    params: {
      alarmId: { kind: "uuid", required: true },
      occurrenceId: { kind: "uuid", required: true },
      /** The planned fire time; absent for test rings (ids.md). */
      scheduledForUtc: { kind: "scheduledForUtc", required: false },
      kind: { kind: "occurrenceKind", required: false },
    },
    presentation: "fullScreenModal",
    deepLink: true,
    titleKey: "nav.alarm.ringing",
  },
  {
    id: "alarm.recital",
    layer: "alarm",
    file: "alarm/recital.tsx",
    path: "/alarm/recital",
    params: {
      alarmId: { kind: "uuid", required: true },
      occurrenceId: { kind: "uuid", required: true },
    },
    presentation: "fullScreenModal",
    deepLink: false,
    titleKey: "nav.alarm.recital",
  },

  // ── gate layer ──
  // In order: first value before tomorrow (design direction v2 §4.2). The lesson,
  // confession, results and intro flight steps are gate-layer routes that render
  // the same feature components, and settle through the same functions, as the
  // activity screens; activity routes can't open while the onboarding gate is up.
  onboarding("onboarding.welcome", "welcome", "welcome"),
  onboarding("onboarding.pillars", "pillars", "pillars"),
  onboarding("onboarding.meetCompanion", "meet-companion", "meetCompanion"),
  onboarding("onboarding.nameCompanion", "name-companion", "nameCompanion"),
  onboarding("onboarding.yourName", "your-name", "yourName"),
  onboarding("onboarding.firstLesson", "first-lesson", "firstLesson"),
  onboarding("onboarding.firstConfession", "first-confession", "firstConfession"),
  onboarding("onboarding.results", "results", "results"),
  onboarding("onboarding.introFlight", "intro-flight", "introFlight"),
  onboarding("onboarding.alarm", "alarm", "alarm"),
  onboarding("onboarding.alarmPermission", "alarm-permission", "alarmPermission"),
  onboarding("onboarding.notifications", "notifications", "notifications"),
  {
    id: "auth.signIn",
    layer: "gate",
    file: "auth/sign-in.tsx",
    path: "/auth/sign-in",
    params: NO_PARAMS,
    presentation: "modal",
    deepLink: false,
    titleKey: "nav.auth.signIn",
  },
  {
    // Supabase email-link / OAuth return. Its tokens are read by the auth
    // client and never logged, stored in analytics or passed on as params.
    id: "auth.callback",
    layer: "gate",
    file: "auth/callback.tsx",
    path: "/auth/callback",
    params: NO_PARAMS,
    presentation: "modal",
    deepLink: true,
    titleKey: "nav.auth.callback",
  },
  {
    // Dormant: everything is free (D-011). Kept so the access switch can turn
    // premium on later without a new route.
    id: "paywall",
    layer: "gate",
    file: "paywall.tsx",
    path: "/paywall",
    params: NO_PARAMS,
    presentation: "fullScreenModal",
    deepLink: false,
    titleKey: "nav.paywall",
  },

  // ── activity layer ──
  {
    id: "activity.lesson",
    layer: "activity",
    file: "(activity)/lesson/[pathway]/[unit]/[passage].tsx",
    path: "/lesson/:pathway/:unit/:passage",
    params: CONTENT_PARAMS,
    presentation: "fullScreenModal",
    deepLink: true,
    titleKey: "nav.activity.lesson",
  },
  {
    id: "activity.review",
    layer: "activity",
    file: "(activity)/review.tsx",
    path: "/review",
    params: NO_PARAMS,
    presentation: "fullScreenModal",
    deepLink: true,
    titleKey: "nav.activity.review",
  },
  {
    id: "activity.recital",
    layer: "activity",
    file: "(activity)/recital/[pathway]/[unit]/[passage].tsx",
    path: "/recital/:pathway/:unit/:passage",
    params: CONTENT_PARAMS,
    presentation: "fullScreenModal",
    deepLink: true,
    titleKey: "nav.activity.recital",
  },
  {
    id: "activity.confession",
    layer: "activity",
    file: "(activity)/confession/[confession].tsx",
    path: "/confession/:confession",
    // PLACEHOLDER: confession ids are not in the IDs contract (1.0.0) yet.
    params: { confession: { kind: "contentSlug", required: true } },
    presentation: "fullScreenModal",
    deepLink: true,
    titleKey: "nav.activity.confession",
  },
  {
    // Shown after settlement; reached only from inside an activity. Activity
    // session ids never appear in URLs (ids.md), so the screen reads the
    // session it shows from the activity store, not from a route param.
    id: "activity.results",
    layer: "activity",
    file: "(activity)/results.tsx",
    path: "/results",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: false,
    titleKey: "nav.activity.results",
  },
  {
    // An alarm recital's result. Never under /alarm: the root layout takes every /alarm route for
    // the alarm itself, so a second ring could not open over it.
    id: "activity.wakeResult",
    layer: "activity",
    file: "(activity)/wake-result.tsx",
    path: "/wake-result",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: false,
    titleKey: "nav.activity.wakeResult",
  },
  {
    id: "streak.today",
    layer: "activity",
    file: "(activity)/streak.tsx",
    path: "/streak",
    params: NO_PARAMS,
    presentation: "sheet",
    deepLink: true,
    titleKey: "nav.streak.today",
  },

  // ── tabs layer ──
  {
    id: "tabs.home",
    layer: "tabs",
    file: "(tabs)/index.tsx",
    path: "/",
    params: NO_PARAMS,
    presentation: "tab",
    deepLink: true,
    titleKey: "nav.tabs.home",
  },
  {
    // Memorize (D-029): the Scripture path. Was `tabs.learn` at /learn until 2.0.0;
    // /learn links still open it (LEGACY_PATH_ALIASES).
    id: "tabs.memorize",
    layer: "tabs",
    file: "(tabs)/memorize/index.tsx",
    path: "/memorize",
    params: NO_PARAMS,
    presentation: "tab",
    deepLink: true,
    titleKey: "nav.tabs.memorize",
  },
  {
    // The Scripture tree and its list of branches (V3). A branch itself is `memorize.unit`.
    id: "memorize.branches",
    layer: "tabs",
    file: "(tabs)/memorize/branches.tsx",
    path: "/memorize/branches",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.memorize.branches",
  },
  {
    // My Scriptures (V3): every passage the user has started.
    id: "memorize.library",
    layer: "tabs",
    file: "(tabs)/memorize/library.tsx",
    path: "/memorize/library",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.memorize.library",
  },
  {
    // One passage: its text, what the user has done with it and what they can do next.
    id: "memorize.passage",
    layer: "tabs",
    file: "(tabs)/memorize/[pathway]/[unit]/[passage].tsx",
    path: "/memorize/:pathway/:unit/:passage",
    params: CONTENT_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.memorize.passage",
  },
  {
    id: "memorize.unit",
    layer: "tabs",
    file: "(tabs)/memorize/[pathway]/[unit].tsx",
    path: "/memorize/:pathway/:unit",
    params: {
      pathway: { kind: "pathwaySlug", required: true },
      unit: { kind: "unitSlug", required: true },
    },
    presentation: "push",
    deepLink: true,
    titleKey: "nav.memorize.unit",
  },
  {
    // Confess (D-029): its own tab root. A list of confessions until G3.5 Phase 2.
    id: "tabs.confess",
    layer: "tabs",
    file: "(tabs)/confess/index.tsx",
    path: "/confess",
    params: NO_PARAMS,
    presentation: "tab",
    deepLink: true,
    titleKey: "nav.tabs.confess",
  },
  // Pushed inside Confess (Confess V3, 5D and 5E). They share the tab's title key.
  ...([
    ["confess.saved", "saved", {}],
    ["confess.item", "item/:confession", { confession: { kind: "contentSlug", required: true } }],
    ["confess.themes", "themes", {}],
    ["confess.theme", "themes/:theme", { theme: { kind: "contentSlug", required: true } }],
    ["confess.focus", "focus", {}],
  ] as const).map(([id, path, params]): ScreenSpec => ({
    id,
    layer: "tabs",
    file: `(tabs)/confess/${id === "confess.themes" ? "themes/index" : path.replace(/:(\w+)/, "[$1]")}.tsx`,
    path: `/confess/${path}`,
    params,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.tabs.confess",
  })),
  {
    id: "tabs.alarms",
    layer: "tabs",
    file: "(tabs)/alarms/index.tsx",
    path: "/alarms",
    params: NO_PARAMS,
    presentation: "tab",
    deepLink: true,
    titleKey: "nav.tabs.alarms",
  },
  {
    id: "alarms.new",
    layer: "tabs",
    file: "(tabs)/alarms/new.tsx",
    path: "/alarms/new",
    params: NO_PARAMS,
    presentation: "sheet",
    deepLink: true,
    titleKey: "nav.alarms.new",
  },
  {
    // Before `/alarms/:alarmId`. The screen checks for itself that there is something to show.
    id: "alarms.missed",
    layer: "tabs",
    file: "(tabs)/alarms/missed.tsx",
    path: "/alarms/missed",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: false,
    titleKey: "nav.alarms.missed",
  },
  {
    id: "alarms.edit",
    layer: "tabs",
    file: "(tabs)/alarms/[alarmId].tsx",
    path: "/alarms/:alarmId",
    params: { alarmId: { kind: "uuid", required: true } },
    presentation: "sheet",
    deepLink: true,
    titleKey: "nav.alarms.edit",
  },
  {
    // Flock (D-037): friends, shared streaks and missions.
    id: "tabs.flock",
    layer: "tabs",
    file: "(tabs)/flock/index.tsx",
    path: "/flock",
    params: NO_PARAMS,
    presentation: "tab",
    deepLink: true,
    titleKey: "nav.tabs.flock",
  },
  {
    // Me opens from the Home avatar, over the tabs (D-037). Its path is unchanged.
    id: "me.hub",
    layer: "tabs",
    file: "me/index.tsx",
    path: "/me",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.me.hub",
  },
  {
    id: "me.goals",
    layer: "tabs",
    file: "me/goals.tsx",
    path: "/me/goals",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.me.goals",
  },
  {
    id: "me.progress",
    layer: "tabs",
    file: "me/progress.tsx",
    path: "/me/progress",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.me.progress",
  },
  {
    id: "me.journal",
    layer: "tabs",
    file: "me/journal.tsx",
    path: "/me/journal",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.me.journal",
  },
  {
    id: "me.settings",
    layer: "tabs",
    file: "me/settings/index.tsx",
    path: "/me/settings",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.me.settings",
  },
  {
    id: "me.alarmHelp",
    layer: "tabs",
    file: "me/settings/alarm.tsx",
    path: "/me/settings/alarm",
    params: NO_PARAMS,
    presentation: "push",
    deepLink: true,
    titleKey: "nav.me.alarmHelp",
  },
];

/** Phase 3 internal page ids at /onboarding. Never accepted as external link targets. */
export const ONBOARDING_PAGES = ["welcome","reason","obstacles","familiarity","translation","story","meet-companion","name-companion","rhythm","passage","recall","feedback","declaration","confession","milestone","streak","week","alarm-intro","wake-time","repeat","recital-mode","checks","alarm-permission","test-alarm","commitment","reminders","save-progress","plan","handoff"] as const;

/** The legacy onboarding routes, in order (design direction v2 §4.2). Returning users see a short version: meet, name, intro flight. */
export const ONBOARDING_STEPS = [
  "onboarding.welcome",
  "onboarding.pillars",
  "onboarding.meetCompanion",
  "onboarding.nameCompanion",
  "onboarding.yourName",
  "onboarding.firstLesson",
  "onboarding.firstConfession",
  "onboarding.results",
  "onboarding.introFlight",
  "onboarding.alarm",
  "onboarding.alarmPermission",
  "onboarding.notifications",
] as const satisfies readonly ScreenId[];

/** The five tabs, in order (D-037): Home, Memorize, Confess, Alarms, Flock. */
export const TABS = ["tabs.home", "tabs.memorize", "tabs.confess", "tabs.alarms", "tabs.flock"] as const satisfies readonly ScreenId[];

/**
 * Old first path segments that still open their new screen. `/learn` (before
 * 2.0.0) now opens Memorize, so links already sent keep working.
 */
export const LEGACY_PATH_ALIASES: Readonly<Record<string, string>> = {
  learn: "memorize",
};

/** Where an unknown or invalid link lands. Never an error screen. */
export const FALLBACK_SCREEN = "tabs.home" as const satisfies ScreenId;

export function screenById(id: ScreenId): ScreenSpec {
  const spec = SCREENS.find((s) => s.id === id);
  if (!spec) throw new Error(`Unknown screen ${id}`);
  return spec;
}

// ── Gating rule ─────────────────────────────────────────────────────────────

/** What the access logic decides: A7's access switch (lib/access.ts), mapped by lib/rootGate.ts `accessStateFor`. */
export type AccessState = "loading" | "onboarding" | "signIn" | "paywall" | "open";

/**
 * Where the alarm session is, from the native alarm module and the alarm
 * session store, NOT from the current route: a route can be replaced, the
 * ringing sound cannot.
 * - `ringing`: an occurrence is ringing (including after a snooze re-ring)
 * - `afterStop`: stopped, and the user chose the recital that follows
 * - `none`: no alarm session
 */
export type AlarmFlow = "none" | "ringing" | "afterStop";

export interface RootLayerInput {
  alarmFlow: AlarmFlow;
  access: AccessState;
}

export type RootLayerDecision =
  /** Show the alarm layer. No gate screen, overlay or redirect is allowed. */
  | { layer: "alarm"; screen: "alarm.ringing" | "alarm.recital" }
  /** Show a gate. `loading` is a plain loading view, never a blank screen. */
  | { layer: "gate"; gate: Exclude<AccessState, "open"> }
  /** The app (tabs and activities) is open. */
  | { layer: "app" };

/**
 * THE GATING RULE (EXECUTION_PLAN §4 rule 2, D-003, D-006). The alarm flow is
 * checked first and access is never consulted while an alarm is ringing, so
 * no access state (loading, offline, signed out, expired, paywall) can cover
 * or replace the ringing screen. The root layout calls this and renders only
 * what it returns; gate overlays are drawn only for `layer: "gate"`.
 */
export function resolveRootLayer({ alarmFlow, access }: RootLayerInput): RootLayerDecision {
  if (alarmFlow === "ringing") return { layer: "alarm", screen: "alarm.ringing" };
  if (alarmFlow === "afterStop") return { layer: "alarm", screen: "alarm.recital" };
  if (access === "open") return { layer: "app" };
  return { layer: "gate", gate: access };
}

// ── Deep links ──────────────────────────────────────────────────────────────

export type DeepLinkResult =
  | { ok: true; screen: ScreenId; params: Record<string, string> }
  | { ok: false; screen: typeof FALLBACK_SCREEN; reason: "scheme" | "unknownPath" | "notLinkable" | "badParam" };

function fallback(reason: "scheme" | "unknownPath" | "notLinkable" | "badParam"): DeepLinkResult {
  return { ok: false, screen: FALLBACK_SCREEN, reason };
}

function safeDecode(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}

function splitQuery(query: string): Record<string, string> | null {
  const out: Record<string, string> = {};
  if (query === "") return out;
  for (const pair of query.split("&")) {
    if (pair === "") continue;
    const eq = pair.indexOf("=");
    const key = safeDecode(eq === -1 ? pair : pair.slice(0, eq));
    const value = safeDecode(eq === -1 ? "" : pair.slice(eq + 1));
    if (key === null || value === null) return null;
    out[key] = value;
  }
  return out;
}

/** `got` is the link's path, already split and decoded. */
function matchPath(pattern: string, got: readonly string[]): Record<string, string> | null {
  const want = pattern.split("/").filter(Boolean);
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i += 1) {
    const w = want[i];
    if (w.startsWith(":")) params[w.slice(1)] = got[i];
    else if (w !== got[i]) return null;
  }
  return params;
}

/**
 * Turns `biblewake://lesson/rooted-in-the-word/unit-01/jhn-3-16` (or the path
 * alone, `/lesson/...`) into a screen and validated params. Static segments
 * win over params (`/alarms/new` before `/alarms/:alarmId`). Unknown query
 * params are dropped. Anything invalid falls back to Home: a bad link never
 * crashes and never shows an error screen.
 */
export function parseDeepLink(url: string): DeepLinkResult {
  let rest = url.trim();
  const schemeEnd = rest.indexOf("://");
  if (schemeEnd !== -1) {
    if (rest.slice(0, schemeEnd).toLowerCase() !== URL_SCHEME) return fallback("scheme");
    rest = `/${rest.slice(schemeEnd + 3)}`;
  }
  const hash = rest.indexOf("#");
  if (hash !== -1) rest = rest.slice(0, hash);
  const q = rest.indexOf("?");
  const path = q === -1 ? rest : rest.slice(0, q);
  const query = splitQuery(q === -1 ? "" : rest.slice(q + 1));
  const segments = path.split("/").filter(Boolean).map(safeDecode);
  if (query === null || segments.includes(null)) return fallback("badParam");
  const decodedPath = [...(segments as string[])];
  if (decodedPath.length > 0 && LEGACY_PATH_ALIASES[decodedPath[0]] !== undefined) {
    decodedPath[0] = LEGACY_PATH_ALIASES[decodedPath[0]];
  }

  // Static matches first, then patterns with params.
  const candidates = [...SCREENS].sort(
    (a, b) => Number(a.path.includes(":")) - Number(b.path.includes(":")),
  );
  for (const spec of candidates) {
    const pathParams = matchPath(spec.path, decodedPath);
    if (pathParams === null) continue;
    if (!spec.deepLink) return fallback("notLinkable");
    const params: Record<string, string> = {};
    for (const [name, p] of Object.entries(spec.params)) {
      const value = pathParams[name] ?? query[name];
      if (value === undefined) {
        if (p.required) return fallback("badParam");
        continue;
      }
      if (!isValidParam(p.kind, value)) return fallback("badParam");
      params[name] = value;
    }
    return { ok: true, screen: spec.id, params };
  }
  return fallback("unknownPath");
}

/** Builds the link for a screen. Throws on an unlinkable screen or bad params (a programming error). */
export function buildDeepLink(screen: ScreenId, params: Record<string, string> = {}): string {
  const spec = screenById(screen);
  if (!spec.deepLink) throw new Error(`${screen} is not deep-linkable`);
  const query: string[] = [];
  let path = spec.path;
  for (const [name, p] of Object.entries(spec.params)) {
    const value = params[name];
    if (value === undefined) {
      if (p.required) throw new Error(`${screen}: missing ${name}`);
      continue;
    }
    if (!isValidParam(p.kind, value)) throw new Error(`${screen}: invalid ${name}`);
    if (path.includes(`:${name}`)) path = path.replace(`:${name}`, encodeURIComponent(value));
    else query.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  }
  return `${URL_SCHEME}://${path.replace(/^\//, "")}${query.length ? `?${query.join("&")}` : ""}`;
}

/**
 * What to do with a link that arrives while a gate is showing. The alarm
 * layer opens at once; anything else waits until the gate clears (one pending
 * link, the newest wins) and then opens, so a link never skips onboarding.
 */
export function deepLinkTiming(screen: ScreenId, root: RootLayerDecision): "openNow" | "afterGate" | "afterAlarm" {
  const layer = screenById(screen).layer;
  if (layer === "alarm") return "openNow";
  if (root.layer === "alarm") return "afterAlarm";
  if (root.layer === "gate") return "afterGate";
  return "openNow";
}
