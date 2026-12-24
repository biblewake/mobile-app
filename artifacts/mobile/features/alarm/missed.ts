// Missed alarms: what the phone really reports, and which saved alarm it was about.
//
// Two reports count:
//   - `missed`: Android could not ring in time (the phone was off, or the clock jumped)
//   - `stopped` with reason `timeout`: it rang until its limit and nobody stopped it. On iPhone the
//     app only learns this while it is running.
// AlarmKit reports nothing about an alarm that rang with the app closed, so then nothing is claimed.
//
// The reports carry no alarm id. An occurrence id is derived from the alarm id and its planned time,
// so an alarm matches only if it produces that very id. Test rings have random ids and never match.
//
// No React Native imports, so the Node tests can load it.
import { legacyAlarmToSpec } from "./legacyAlarm.ts";
import { occurrenceIdFor } from "./occurrenceId.ts";
import { slotForRing } from "./schedule.ts";
import type { NativeAlarmEvent } from "../../lib/contracts/alarm.ts";
import { UUID_PATTERN } from "../../lib/contracts/ids.ts";
import type { AlarmRecitalRequest } from "../../lib/contracts/reward-settlement.ts";

export interface Unanswered {
  occurrenceId: string;
  /** Known for `missed`; a timeout only says when it ended. */
  scheduledForUtc: string | null;
  atUtc: string;
}

type SavedAlarm = Parameters<typeof legacyAlarmToSpec>[0] & { alarmType?: "verse" | "normal"; verseMode?: "memory" | "declare" };

export function unansweredFrom(event: NativeAlarmEvent, nowUtc: string): Unanswered | null {
  if (event.type === "missed") return { occurrenceId: event.occurrenceId, scheduledForUtc: event.scheduledForUtc, atUtc: nowUtc };
  if (event.type === "stopped" && event.reason === "timeout") return { occurrenceId: event.occurrenceId, scheduledForUtc: null, atUtc: event.atUtc };
  return null;
}

/** How long a report waits for its account to be signed in and its alarms loaded. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
export function stillUseful(item: Unanswered, nowMs: number): boolean {
  return nowMs - Date.parse(item.atUtc) < KEEP_MS;
}

const HOUR = 60 * 60 * 1000;

/** The planned time at which this alarm produces the reported occurrence, or null. */
function plannedTime(alarm: SavedAlarm, item: Unanswered, timeZone: string): string | null {
  const fits = (at: string | null | undefined) => !!at && occurrenceIdFor(alarm.id.toLowerCase(), at) === item.occurrenceId;
  if (item.scheduledForUtc) return fits(item.scheduledForUtc) ? item.scheduledForUtc : null;
  const ended = Date.parse(item.atUtc);
  // A one-time alarm's date is worked out from "now", so look from shortly before the ring, then further back.
  for (const back of [2 * HOUR, 23 * HOUR]) {
    const at = slotForRing(legacyAlarmToSpec(alarm, new Date(ended - back)), ended, timeZone)?.scheduledForUtc;
    if (fits(at)) return at as string;
  }
  return null;
}

export type MissedMatch =
  | { kind: "none" }
  /** An ordinary alarm: nothing to do with Scripture, so nothing to record. */
  | { kind: "ordinary" }
  | { kind: "scripture"; body: MissedBody };

export type MissedBody = Pick<AlarmRecitalRequest, "activitySessionId" | "startedAtUtc" | "completedAtUtc" | "occurrence" | "mode" | "outcome" | "scripture" | "evidence">;

/** The settlement for a report, if one of these alarms produced it. Never earns anything. */
export function matchMissed(item: Unanswered, alarms: readonly SavedAlarm[], timeZone: string, activitySessionId: string): MissedMatch {
  for (const alarm of alarms) {
    if (!UUID_PATTERN.test(alarm.id.toLowerCase())) continue;
    const scheduledForUtc = plannedTime(alarm, item, timeZone);
    if (!scheduledForUtc) continue;
    if (alarm.alarmType === "normal") return { kind: "ordinary" };
    return {
      kind: "scripture",
      body: {
        activitySessionId,
        startedAtUtc: scheduledForUtc,
        completedAtUtc: item.atUtc,
        occurrence: { occurrenceId: item.occurrenceId, alarmId: alarm.id.toLowerCase(), scheduledForUtc, kind: "scheduled", snoozeCount: 0 },
        mode: alarm.verseMode ?? "memory",
        outcome: "missed",
        scripture: null,
        evidence: { method: "none", score: null, passMark: null, scoredOffline: false, attempts: 0, hintsUsed: 0 },
      } as MissedBody,
    };
  }
  return { kind: "none" };
}
