// Settlement request builders (BW-G2-10). Pure: no React Native imports, so lib/settlement
// tests run them under Node.
//
// A feature supplies only what it knows about the activity (the session id it created when
// the activity started, the device times and the per-type fields). The builder adds the
// fields every request carries: schemaVersion, activityType, installationId, deviceTimeZone,
// clientCreatedAtUtc, clientSentAtUtc and appVersion. The request never carries XP, energy,
// a streak or a local date (settlement contract invariant 4).
import { SETTLEMENT_FUNCTIONS, SETTLEMENT_SCHEMA_VERSION } from "../../lib/contracts/reward-settlement.ts";
import { UUID_PATTERN, UUID_V4_PATTERN } from "../../lib/contracts/ids.ts";
import type { ActivityType, SettlementRequest } from "../../lib/contracts/reward-settlement.ts";

/** The request type for one activity type. */
export type RequestFor<K extends ActivityType> = Extract<SettlementRequest, { activityType: K }>;

/** Fields the builder fills in; everything else comes from the feature. */
export type GeneratedField =
  | "schemaVersion"
  | "activityType"
  | "installationId"
  | "deviceTimeZone"
  | "clientCreatedAtUtc"
  | "clientSentAtUtc"
  | "appVersion";

/**
 * What a feature passes to `settle(kind, body)`: the activity session id (created when the
 * activity started, ids contract), `startedAtUtc`, `completedAtUtc` and the per-type fields.
 */
export type SettleBody<K extends ActivityType> = Omit<RequestFor<K>, GeneratedField>;

/** Device facts the builder adds, captured when the activity finishes. */
export interface RequestContext {
  installationId: string;
  appVersion: string;
  /** The device's IANA zone at completion (settlement contract: local-day attribution). */
  deviceTimeZone: string;
  /** Device clock, epoch ms. */
  nowMs: number;
}

export const utcInstant = (ms: number): string => new Date(ms).toISOString();

/** The RPC that settles an activity type (`supabase.rpc(name, { request })`). */
export const rpcFor = (kind: ActivityType): string => SETTLEMENT_FUNCTIONS[kind];

/**
 * A complete request for `kind`. Built once, when the activity finishes, and then sent
 * unchanged on every retry except for `clientSentAtUtc` (settlement idempotency rule 2).
 * Throws on a programming error (a malformed id), which the server would reject anyway.
 */
export function buildRequest<K extends ActivityType>(kind: K, body: SettleBody<K>, ctx: RequestContext): RequestFor<K> {
  const { activitySessionId } = body as { activitySessionId: string };
  if (!UUID_V4_PATTERN.test(activitySessionId)) {
    throw new TypeError(`activitySessionId must be a lowercase UUIDv4: ${activitySessionId}`);
  }
  if (!UUID_PATTERN.test(ctx.installationId)) {
    throw new TypeError(`installationId must be a lowercase UUID: ${ctx.installationId}`);
  }
  const created = utcInstant(ctx.nowMs);
  return {
    ...body,
    schemaVersion: SETTLEMENT_SCHEMA_VERSION,
    activityType: kind,
    installationId: ctx.installationId,
    deviceTimeZone: ctx.deviceTimeZone,
    clientCreatedAtUtc: created,
    clientSentAtUtc: created,
    appVersion: ctx.appVersion,
  } as unknown as RequestFor<K>;
}
