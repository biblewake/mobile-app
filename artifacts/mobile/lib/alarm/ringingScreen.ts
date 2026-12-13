/**
 * Pure decisions for the ringing screen (`app/alarm/ringing.tsx`, BW-G3-02),
 * so they run in the Node tests. Nothing here is on the stop path: stopping
 * is `nativeAlarm.stop()`, which needs none of it (native alarm contract §4.1).
 *
 * The screen renders from native state (`nativeAlarm.getRinging()`, contract
 * §4.8) and uses the route only as a hint: every link form reaches it
 * (lib/incomingLink.ts), legacy and contract, and a ring with no link at all
 * (iOS AlarmKit, an open app) carries no params.
 */
import type { RingingState, ScheduledOccurrence } from "../contracts/alarm.ts";
import type { RingParams } from "../alarmRecital.ts";

/** The route params any link form can bring (legacy `alarm-ringing` and contract `alarm/ringing`). */
export interface RingRouteParams {
  alarmId?: string;
  occurrenceId?: string;
  scheduledForUtc?: string;
  kind?: string;
  isTest?: string;
  fromHelp?: string;
  fromAlarmKit?: string;
  nativeOccurrence?: string;
  type?: string;
  snoozeCount?: string;
}

/** Only string params; expo-router can hand arrays for repeated keys. */
export function cleanRingParams(raw: Readonly<Record<string, unknown>>): RingRouteParams {
  const out: Record<string, string> = {};
  for (const key of ["alarmId", "occurrenceId", "scheduledForUtc", "kind", "isTest", "fromHelp", "fromAlarmKit", "nativeOccurrence", "type", "snoozeCount"]) {
    const value = raw[key];
    if (typeof value === "string" && value !== "") out[key] = value;
  }
  return out;
}

/** Whether this is a test ring (never rewarded): the native state wins over the link. */
export function isTestRing(params: RingRouteParams, ringing: RingingState | null): boolean {
  if (ringing) return ringing.kind === "test";
  return params.isTest === "true" || params.kind === "test";
}

/** A real alarm interrupting a test cannot count as a successful help test. */
export function returnToAlarmHelp(params: RingRouteParams, sawRealRing: boolean): boolean {
  return !sawRealRing && !params.occurrenceId && params.kind !== "scheduled" && params.fromHelp === "1" && params.isTest === "true";
}

/** The alarm whose verse and checks the screen uses: native first, then the link. */
export function ringAlarmId(params: RingRouteParams, ringing: RingingState | null): string | null {
  return ringing?.alarmId ?? params.alarmId ?? null;
}

/**
 * What the recital settles against (lib/alarmRecital.ts `occurrenceFromRing`): the occurrence
 * and snooze count from native state when it is ringing, the planned time from the link or from
 * the native list (iOS rings carry no link). `occurrenceFromRing` still checks the id is the one
 * the IDs contract derives, so a wrong pairing is simply not settled.
 */
export function ringParamsForRecital(
  params: RingRouteParams,
  ringing: RingingState | null,
  listed: readonly ScheduledOccurrence[] = [],
): RingParams {
  const occurrenceId = ringing?.occurrenceId ?? params.occurrenceId;
  const fromList = occurrenceId ? listed.find((o) => o.occurrenceId === occurrenceId) : undefined;
  const snoozeCount = ringing ? ringing.snoozeCount : Number(params.snoozeCount ?? "0") || 0;
  return {
    alarmId: ringAlarmId(params, ringing) ?? undefined,
    occurrenceId,
    scheduledForUtc: params.scheduledForUtc ?? fromList?.scheduledForUtc,
    isTest: isTestRing(params, ringing) ? "true" : undefined,
    snoozeCount: String(Math.max(0, snoozeCount)),
  };
}

/**
 * Whether the Snooze pill shows: the engine snoozes, something is ringing natively, and the
 * alarm's own policy (from the offline cache) allows another one. Native still decides
 * (`snooze()` returns `limit-reached` or `not-allowed`); this only avoids offering a dead button.
 */
export function snoozeOffered(ringing: RingingState | null, engineSnoozes: boolean): boolean {
  if (!engineSnoozes || !ringing) return false;
  const policy = ringing.cached?.spec.snooze;
  if (!policy) return false;
  return policy.allowed && ringing.snoozeCount < policy.maxCount;
}

/** The main button: the recital (with any wake-up checks first, D-024), or none at all. */
export type PrimaryAction = "recital" | "none";

/**
 * "Say today's verse" needs the alarm record (its verse and checks). After an offline cold start
 * the record can be missing; then the screen offers Stop only (contract §4.8), and stopping still
 * works because it needs nothing but native state.
 */
export function primaryAction(alarmLoaded: boolean): PrimaryAction {
  return alarmLoaded ? "recital" : "none";
}

/** Route params for the ringing screen from native state, for a ring that came with no link. */
export function ringingRouteParams(ringing: RingingState): Record<string, string> {
  const params: Record<string, string> = { occurrenceId: ringing.occurrenceId, snoozeCount: String(ringing.snoozeCount) };
  if (ringing.alarmId) params.alarmId = ringing.alarmId;
  if (ringing.kind === "test") params.isTest = "true";
  else params.nativeOccurrence = "true";
  return params;
}

/** The verse a recital uses, and where it came from. */
export interface RecitalVerse {
  alarmId: string;
  reference: string;
  text: string;
  /** "record": the app's alarm (legacy verse and its wake-up checks). "cache": native offline cache (§4.8). */
  source: "record" | "cache";
}

/**
 * The verse for "Say today's verse" (contract §4.8). The app's alarm record comes first (it holds
 * the verse the user chose and its wake-up checks). With no record (an offline cold start), the
 * native offline cache's seeded passage is used, so the recital still runs; there are no checks
 * then, because their settings live only in the record. Null when neither exists: Stop only.
 *
 * The cache is used only once the alarms have finished loading (`recordsLoaded`) and there is
 * still no record. While they load, the answer is null (Stop only, no recital yet): otherwise an
 * early slide would skip the user's wake-up checks, and the recital's verse could change under
 * it when the record arrives.
 */
export function recitalVerse(
  record: { id: string; verseRef?: string; verseText?: string } | null | undefined,
  ringing: RingingState | null,
  cachedReference: string | null,
  recordsLoaded: boolean,
): RecitalVerse | null {
  if (record) return { alarmId: record.id, reference: record.verseRef ?? "", text: record.verseText ?? "", source: "record" };
  if (!recordsLoaded) return null;
  const passage = ringing?.cached?.spec.passage;
  if (passage?.text) {
    return { alarmId: ringing?.alarmId ?? ringing?.cached?.spec.alarmId ?? "", reference: cachedReference ?? "", text: passage.text, source: "cache" };
  }
  return null;
}

/**
 * Whether the checks or the recital must show a Stop for ANOTHER ring (QA-11a). The screen's own
 * ring keeps ringing through the checks on purpose (D-024) and is already stopped for the recital,
 * so only a different occurrence counts. Native Stop works either way; this is the in-app one.
 */
export function secondRingOffered(
  phase: "ringing" | "checks" | "recital",
  ringing: RingingState | null,
  currentOccurrenceId: string | null,
): boolean {
  if (phase === "ringing" || !ringing) return false;
  return ringing.occurrenceId !== currentOccurrenceId;
}

/**
 * The occurrence the screen is about, when the link didn't name one: the first native read, or a
 * ring that starts while the screen is still on its ring phase. A ring that starts during the
 * checks or the recital is another alarm (QA-11a) and is never adopted, so it keeps its own Stop.
 */
export function adoptOccurrenceId(
  current: string | null,
  phase: "ringing" | "checks" | "recital",
  ringing: RingingState | null,
): string | null {
  if (current || !ringing || phase !== "ringing") return current;
  return ringing.occurrenceId;
}

/** Hold-to-stop length (DESIGN_DIRECTION §4.6: about one second, against pocket taps). */
export const STOP_HOLD_MS = 1000;

// Native stop is idempotent. A false result can mean silence OR emergency fallback.
// Recheck that ambiguous case before allowing a mic, dismissal or a success caption.
export async function confirmSilence(
  result: { wasRinging: boolean },
  getRinging: () => Promise<RingingState | null>,
  stillCurrent: () => boolean,
): Promise<void> {
  if ((!result.wasRinging && await getRinging()) || !stillCurrent()) {
    throw new Error("Alarm has not stopped");
  }
}
