/**
 * The client analytics pipeline, pure parts (BW-G2-09; event dictionary contract 1.3.0).
 *
 * - validateClientEvent: only the dictionary's client events go out, and every property is
 *   checked against events.ts (name, type, enum value). Anything else is dropped (invariants 3, 5).
 * - buildTrackEvent: the Mixpanel /track payload. distinct_id is the pseudonymous analytics_id
 *   after sign-in and `$device:<installationId>` before (principle 4). Never an email, a name or
 *   the auth id. `$insert_id` is the event's random event_id, so a re-sent event is a duplicate.
 * - createClientEventQueue: the device queue. Bounded at 500 (oldest dropped first), persisted,
 *   sent in batches with the original occurred_at_utc and event_id ("Error and offline behaviour").
 *
 * The app glue (AsyncStorage, fetch, identity, AppState) is features/analytics/index.ts.
 */
import {
  COMMON_PROPERTIES,
  EVENTS,
  EVENT_SCHEMA_VERSION,
  FORBIDDEN_PROPERTY_NAMES,
  type EventName,
  type EventProperties,
  type PropertyType,
} from "../contracts/events.ts";

export type ClientEventName = {
  [K in EventName]: (typeof EVENTS)[K]["source"] extends "client" ? K : never;
}[EventName];

export const CLIENT_EVENT_NAMES = (Object.keys(EVENTS) as EventName[]).filter(
  (name) => EVENTS[name].source === "client",
) as ClientEventName[];

const CLIENT_EVENTS = new Set<string>(CLIENT_EVENT_NAMES);
const FORBIDDEN = new Set<string>(FORBIDDEN_PROPERTY_NAMES);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Largest queue on the device; the oldest event is dropped first. */
export const MAX_QUEUED_EVENTS = 500;
/** Mixpanel's /track takes at most 50 events per request. */
export const TRACK_BATCH_SIZE = 50;

export type Scalar = string | number | boolean | null;

export type ValidationResult =
  | { ok: true; properties: Record<string, Scalar> }
  | { ok: false; reason: string };

function matchesType(type: PropertyType, value: unknown): boolean {
  if (value === null) return true;
  if (typeof type !== "string") return typeof value === "string" && type.includes(value);
  switch (type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return typeof value === "string";
    case "date":
      return typeof value === "string" && DATE.test(value);
  }
  return false;
}

/**
 * Checks one client event against the dictionary. An unknown event, an unknown or forbidden
 * property, or a wrongly typed value rejects the whole event. Missing properties are sent as null.
 */
export function validateClientEvent(name: string, properties: unknown): ValidationResult {
  if (!CLIENT_EVENTS.has(name)) return { ok: false, reason: `not_a_client_event:${name}` };
  if (properties === null || typeof properties !== "object" || Array.isArray(properties)) {
    return { ok: false, reason: "properties_not_an_object" };
  }
  const spec = EVENTS[name as ClientEventName].properties as Readonly<Record<string, PropertyType>>;
  const out: Record<string, Scalar> = {};
  for (const [key, value] of Object.entries(properties as Record<string, unknown>)) {
    if (value === undefined) continue;
    if (FORBIDDEN.has(key.toLowerCase())) return { ok: false, reason: `forbidden_property:${key}` };
    const type = spec[key];
    if (type === undefined) return { ok: false, reason: `unknown_property:${key}` };
    if (!matchesType(type, value)) return { ok: false, reason: `wrong_type:${key}` };
    out[key] = value as Scalar;
  }
  for (const key of Object.keys(spec)) if (!(key in out)) out[key] = null;
  return { ok: true, properties: out };
}

/** One validated event as kept in the queue: everything fixed at the moment it happened. */
export interface QueuedClientEvent {
  name: ClientEventName;
  eventId: string;
  occurredAtMs: number;
  /** The signed-in user's analytics_id when the event happened; null = signed out. */
  analyticsId: string | null;
  /** Dictionary properties plus the common ones (event_id, schema_version, occurred_at_utc, app_version, platform). */
  properties: Record<string, Scalar>;
}

export interface EventContext {
  eventId: string;
  occurredAtMs: number;
  analyticsId: string | null;
  appVersion: string;
  platform: "ios" | "android";
}

/** Validates and stamps an event, or returns the reason it is dropped. */
export function prepareClientEvent<N extends ClientEventName>(
  name: N,
  properties: Partial<EventProperties<N>>,
  context: EventContext,
): { ok: true; event: QueuedClientEvent } | { ok: false; reason: string } {
  const checked = validateClientEvent(name, properties);
  if (!checked.ok) return checked;
  const common: Record<keyof typeof COMMON_PROPERTIES, Scalar> = {
    event_id: context.eventId,
    schema_version: EVENT_SCHEMA_VERSION,
    occurred_at_utc: new Date(context.occurredAtMs).toISOString(),
    app_version: context.appVersion,
    platform: context.platform,
  };
  return {
    ok: true,
    event: {
      name,
      eventId: context.eventId,
      occurredAtMs: context.occurredAtMs,
      analyticsId: context.analyticsId,
      properties: { ...checked.properties, ...common },
    },
  };
}

export interface TrackEvent {
  event: string;
  properties: Record<string, Scalar>;
}

/**
 * The Mixpanel /track payload. Simplified ID merge: every event carries `$device_id`, and
 * signed-in events also carry `$user_id`, which links the device's earlier events to the user.
 */
export function buildTrackEvent(event: QueuedClientEvent, token: string, installationId: string): TrackEvent {
  // Signed out: no distinct_id, so Mixpanel assigns `$device:<installationId>` itself (its
  // documented server-side pattern). Signed in: distinct_id must equal $user_id.
  const identity: Record<string, Scalar> = event.analyticsId
    ? { distinct_id: event.analyticsId, $user_id: event.analyticsId, $device_id: installationId }
    : { $device_id: installationId };
  return {
    event: event.name,
    properties: {
      ...event.properties,
      ...identity,
      token,
      time: event.occurredAtMs,
      $insert_id: event.eventId,
    },
  };
}

/** What a send attempt came to. */
export type SendResult =
  /** Accepted (or refused for bad data, which no retry would fix): remove the batch. */
  | "done"
  /** Offline, rate limited or a server error: keep the batch for later. */
  | "retry";

export interface ClientQueueOptions {
  storage: { load(): Promise<string | null>; save(value: string): Promise<void> };
  send(batch: QueuedClientEvent[]): Promise<SendResult>;
  max?: number;
  batchSize?: number;
}

const STORAGE_VERSION = 1;

/**
 * The device queue. enqueue() is synchronous and never throws; persistence and sending are
 * async and their failures are swallowed, so tracking can never block or break a screen.
 */
export function createClientEventQueue(options: ClientQueueOptions) {
  const max = options.max ?? MAX_QUEUED_EVENTS;
  const batchSize = options.batchSize ?? TRACK_BATCH_SIZE;
  let events: QueuedClientEvent[] = [];
  let loaded: Promise<void> | null = null;
  let flushing: Promise<boolean> | null = null;

  function trim() {
    if (events.length > max) events = events.slice(events.length - max);
  }

  function load(): Promise<void> {
    loaded ??= (async () => {
      try {
        const raw = await options.storage.load();
        const stored = raw ? (JSON.parse(raw) as { version?: number; events?: QueuedClientEvent[] }) : null;
        if (stored?.version === STORAGE_VERSION && Array.isArray(stored.events)) {
          const known = new Set(events.map((e) => e.eventId));
          // Stored events are older than anything enqueued since launch.
          events = [...stored.events.filter((e) => !known.has(e.eventId)), ...events];
          trim();
        }
      } catch {
        // A corrupt queue is dropped; analytics never break the app.
      }
    })();
    return loaded;
  }

  async function persist() {
    try {
      await options.storage.save(JSON.stringify({ version: STORAGE_VERSION, events }));
    } catch {
      // best-effort
    }
  }

  function enqueue(event: QueuedClientEvent): void {
    events.push(event);
    trim();
    void load().then(persist);
  }

  /** Sends everything queued, batch by batch. Resolves true when the queue is empty. */
  function flush(): Promise<boolean> {
    flushing ??= (async () => {
      try {
        await load();
        while (events.length > 0) {
          const batch = events.slice(0, batchSize);
          let result: SendResult;
          try {
            result = await options.send(batch);
          } catch {
            result = "retry";
          }
          if (result === "retry") return false;
          const sent = new Set(batch.map((e) => e.eventId));
          events = events.filter((e) => !sent.has(e.eventId));
          await persist();
        }
        return true;
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  }

  return {
    enqueue,
    flush,
    size: () => events.length,
    /** For tests: the queued events, oldest first. */
    peek: (): readonly QueuedClientEvent[] => events,
  };
}

export type ClientEventQueue = ReturnType<typeof createClientEventQueue>;

/**
 * Maps a Mixpanel /track response (sent with verbose=1) to the queue's result. Mixpanel says not
 * to retry validation errors, so 200 with `status: 0` and 400 drop the batch; 401/403 (a bad
 * token or the wrong data-residency host), 429 and 5xx keep it.
 */
export function trackResult(status: number): SendResult {
  if (status >= 200 && status < 300) return "done";
  if (status === 400 || status === 413) return "done";
  return "retry";
}
