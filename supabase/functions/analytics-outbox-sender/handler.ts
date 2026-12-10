/**
 * Analytics outbox sender (BW-G2-09, event dictionary contract "Mixpanel mapping").
 *
 * Settlement writes server events into public.analytics_outbox in its own transaction
 * (migration 017). This function runs on a schedule, reads undelivered rows with the service
 * role, sends them to Mixpanel's import API and marks them delivered. A failed delivery adds
 * one to `attempts` and the row is retried later with exponential backoff, worked out from
 * `created_at` and `attempts` (the table has no "next attempt" column). After MAX_ATTEMPTS the
 * row stays undelivered for inspection and is no longer sent. A record Mixpanel rejects as
 * invalid (strict mode) goes straight to MAX_ATTEMPTS: re-sending the same data can't succeed.
 *
 * - `$insert_id` is the deterministic `event_id`, so a re-sent event is dropped by Mixpanel as a
 *   duplicate. Overlapping runs and retries are therefore harmless.
 * - `distinct_id` is users.analytics_id, never the auth id (principle 4).
 * - Rule 7: forbidden property names are stripped and only flat scalar values are sent. Nothing
 *   from an event is ever logged or returned; the reply holds counts only.
 * - A delivery failure never touches settlement: this function only reads the outbox and writes
 *   `delivered_at` and `attempts`.
 *
 * Plain TypeScript with no Deno-only APIs, so the Node tests can run it with injected fetch.
 */

/** Same list as FORBIDDEN_PROPERTY_NAMES in artifacts/mobile/lib/contracts/events.ts (tested). */
export const FORBIDDEN_PROPERTY_NAMES = [
  "email",
  "name",
  "display_name",
  "full_name",
  "companion_name",
  "user_id",
  "phone",
  "transcript",
  "audio",
  "recording",
  "text",
  "verse_text",
  "confession_text",
  "note",
  "location",
  "ip",
  "$email",
  "$name",
  "$phone",
] as const;

/** Mixpanel's own fields, set by the sender only. */
const RESERVED = new Set(["distinct_id", "$insert_id", "time", "token"]);
const FORBIDDEN = new Set<string>(FORBIDDEN_PROPERTY_NAMES);

/** Mixpanel's import API takes at most 2000 events per request. */
export const MIXPANEL_MAX_BATCH = 2000;
export const DEFAULT_BATCH_SIZE = 1000;
/** 2^14 - 1 minutes after creation is about 11 days: then the row is left for inspection. */
export const MAX_ATTEMPTS = 14;
/** Ids per PATCH, to keep request URLs short. */
const UPDATE_CHUNK = 100;

export interface OutboxRow {
  event_id: string;
  name: string;
  occurred_at: string;
  created_at: string;
  attempts: number;
  properties: Record<string, unknown> | null;
  users: { analytics_id: string | null } | null;
}

export interface MixpanelEvent {
  event: string;
  properties: Record<string, string | number | boolean | null>;
}

export interface SenderConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  /** The Mixpanel project secret (function secret MIXPANEL_PROJECT_SECRET). */
  mixpanelSecret: string;
  /** Optional: sent as `project_id` when set (MIXPANEL_PROJECT_ID). */
  mixpanelProjectId?: string;
  /** Optional: `https://api-eu.mixpanel.com` for EU data residency (MIXPANEL_API_HOST). */
  mixpanelHost?: string;
  /** Bearer token the scheduler must present (function secret ANALYTICS_SENDER_TOKEN). */
  senderToken: string;
  batchSize?: number;
  fetcher?: typeof fetch;
  now?: () => number;
}

export interface RunSummary {
  status: "ok" | "mixpanel_unavailable" | "mixpanel_rejected_auth";
  fetched: number;
  due: number;
  delivered: number;
  failed: number;
}

/** Minutes after `created_at` before attempt number `attempts + 1` may run: 0, 1, 3, 7, 15 ... */
export function backoffMinutes(attempts: number): number {
  return attempts <= 0 ? 0 : 2 ** attempts - 1;
}

export function isDue(row: Pick<OutboxRow, "created_at" | "attempts">, nowMs: number): boolean {
  const created = Date.parse(row.created_at);
  if (!Number.isFinite(created)) return true;
  return nowMs >= created + backoffMinutes(row.attempts) * 60_000;
}

/** Flat, dictionary-safe properties: scalars only, no forbidden or reserved names. */
export function cleanProperties(properties: Record<string, unknown> | null): MixpanelEvent["properties"] {
  const out: MixpanelEvent["properties"] = {};
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return out;
  for (const [key, value] of Object.entries(properties)) {
    if (FORBIDDEN.has(key.toLowerCase()) || RESERVED.has(key)) continue;
    if (value === null || typeof value === "string" || typeof value === "boolean") {
      out[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    }
  }
  return out;
}

/** One outbox row as a Mixpanel import event, or null when it can't be sent (no analytics_id). */
export function toMixpanelEvent(row: OutboxRow): MixpanelEvent | null {
  const distinctId = row.users?.analytics_id;
  const time = Date.parse(row.occurred_at);
  if (!distinctId || !Number.isFinite(time)) return null;
  return {
    event: row.name,
    properties: {
      ...cleanProperties(row.properties),
      distinct_id: distinctId,
      $insert_id: row.event_id,
      time,
    },
  };
}

/** One entry of a strict-mode 400's `failed_records`. Mixpanel's docs show both id spellings. */
export interface FailedRecord {
  $insert_id?: unknown;
  insert_id?: unknown;
  index?: unknown;
}

/**
 * The `$insert_id`s of the records Mixpanel rejected, matched to what was sent. A record names
 * itself by `$insert_id` or `insert_id`, or else by its `index` in the request body. Ids that
 * weren't in the request are ignored.
 */
export function rejectedInsertIds(records: FailedRecord[] | undefined, sent: MixpanelEvent[]): Set<string> {
  const sentIds = new Set(sent.map((event) => event.properties.$insert_id));
  const out = new Set<string>();
  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record !== "object") continue;
    let id: unknown = record.$insert_id ?? record.insert_id;
    if (typeof id !== "string" && typeof record.index === "number" && Number.isInteger(record.index)) {
      id = sent[record.index]?.properties.$insert_id;
    }
    if (typeof id === "string" && sentIds.has(id)) out.add(id);
  }
  return out;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type Delivery =
  | { kind: "delivered" }
  | { kind: "partial"; rejectedInsertIds: Set<string> }
  | { kind: "retry" }
  | { kind: "auth" };

export function createOutboxSender(config: SenderConfig) {
  const fetcher = config.fetcher ?? fetch;
  const now = config.now ?? Date.now;
  const batchSize = Math.max(1, Math.min(config.batchSize ?? DEFAULT_BATCH_SIZE, MIXPANEL_MAX_BATCH));
  const rest = `${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/analytics_outbox`;
  const dbHeaders = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  async function readUndelivered(): Promise<OutboxRow[]> {
    const query = new URLSearchParams({
      select: "event_id,name,occurred_at,created_at,attempts,properties,users(analytics_id)",
      delivered_at: "is.null",
      attempts: `lt.${MAX_ATTEMPTS}`,
      // Fresh rows first, so rows waiting out a backoff never starve new ones.
      order: "attempts.asc,created_at.asc",
      limit: String(batchSize),
    });
    const res = await fetcher(`${rest}?${query}`, { headers: dbHeaders });
    if (!res.ok) throw new Error(`outbox read failed: ${res.status}`);
    return (await res.json()) as OutboxRow[];
  }

  async function patch(ids: string[], body: Record<string, unknown>) {
    for (const part of chunks(ids, UPDATE_CHUNK)) {
      const filter = new URLSearchParams({ event_id: `in.(${part.join(",")})`, delivered_at: "is.null" });
      const res = await fetcher(`${rest}?${filter}`, {
        method: "PATCH",
        headers: { ...dbHeaders, Prefer: "return=minimal" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`outbox update failed: ${res.status}`);
    }
  }

  async function markFailed(rows: OutboxRow[]) {
    const byAttempts = new Map<number, string[]>();
    for (const row of rows) {
      const next = row.attempts + 1;
      byAttempts.set(next, [...(byAttempts.get(next) ?? []), row.event_id]);
    }
    for (const [attempts, ids] of byAttempts) await patch(ids, { attempts });
  }

  async function deliver(events: MixpanelEvent[]): Promise<Delivery> {
    const host = (config.mixpanelHost || "https://api.mixpanel.com").replace(/\/$/, "");
    const query = new URLSearchParams({ strict: "1" });
    if (config.mixpanelProjectId) query.set("project_id", config.mixpanelProjectId);
    let res: Response;
    try {
      res = await fetcher(`${host}/import?${query}`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${config.mixpanelSecret}:`)}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(events),
      });
    } catch {
      return { kind: "retry" };
    }
    if (res.ok) return { kind: "delivered" };
    if (res.status === 401 || res.status === 403) return { kind: "auth" };
    if (res.status === 400) {
      // Strict mode: valid records are imported, the invalid ones are listed.
      const body = (await res.json().catch(() => null)) as { failed_records?: FailedRecord[] } | null;
      const rejected = rejectedInsertIds(body?.failed_records, events);
      if (rejected.size > 0) return { kind: "partial", rejectedInsertIds: rejected };
    }
    return { kind: "retry" };
  }

  async function run(): Promise<RunSummary> {
    const rows = await readUndelivered();
    const nowMs = now();
    const due = rows.filter((row) => isDue(row, nowMs));
    const summary: RunSummary = { status: "ok", fetched: rows.length, due: due.length, delivered: 0, failed: 0 };
    if (due.length === 0) return summary;

    const sendable: OutboxRow[] = [];
    const events: MixpanelEvent[] = [];
    const unsendable: OutboxRow[] = [];
    for (const row of due) {
      const event = toMixpanelEvent(row);
      if (event) {
        sendable.push(row);
        events.push(event);
      } else {
        unsendable.push(row);
      }
    }

    let delivered: OutboxRow[] = [];
    let failed: OutboxRow[] = [...unsendable];
    let rejected: OutboxRow[] = [];
    if (events.length > 0) {
      const result = await deliver(events);
      if (result.kind === "auth") {
        // A configuration problem, not the rows' fault: leave attempts alone.
        if (unsendable.length > 0) await markFailed(unsendable);
        return { ...summary, status: "mixpanel_rejected_auth", failed: unsendable.length };
      }
      if (result.kind === "delivered") {
        delivered = sendable;
      } else if (result.kind === "partial") {
        delivered = sendable.filter((row) => !result.rejectedInsertIds.has(row.event_id));
        rejected = sendable.filter((row) => result.rejectedInsertIds.has(row.event_id));
      } else {
        failed = failed.concat(sendable);
        summary.status = "mixpanel_unavailable";
      }
    }

    if (delivered.length > 0) {
      await patch(delivered.map((row) => row.event_id), { delivered_at: new Date(nowMs).toISOString() });
    }
    if (failed.length > 0) await markFailed(failed);
    // Invalid data: parked for inspection at MAX_ATTEMPTS, never sent again.
    if (rejected.length > 0) await patch(rejected.map((row) => row.event_id), { attempts: MAX_ATTEMPTS });
    return { ...summary, delivered: delivered.length, failed: failed.length + rejected.length };
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method !== "POST") return reply(405, { status: "method_not_allowed" });
    if (!config.senderToken || !config.mixpanelSecret || !config.supabaseUrl || !config.serviceRoleKey) {
      return reply(503, { status: "not_configured" });
    }
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!timingSafeEqual(token, config.senderToken)) return reply(401, { status: "unauthorized" });
    try {
      const summary = await run();
      return reply(summary.status === "mixpanel_rejected_auth" ? 502 : 200, { ...summary });
    } catch {
      return reply(500, { status: "error" });
    }
  };
}
