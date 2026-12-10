/**
 * `alarm_stopped` from the native alarm module's events (BW-G2-09). Pure: it follows `ringing`,
 * `snoozed` and `stopped` events and builds the analytics event when a ring stops. It only
 * listens: nothing here can delay or prevent a stop (rule 2, invariant 6).
 *
 * A stop the app never saw ring (for example a notification action while the app was not
 * running) still produces the event, with null for what isn't known.
 */
import type { NativeAlarmEvent } from "../contracts/alarm.ts";
import type { EventProperties } from "../contracts/events.ts";

interface Ring {
  startedAtMs: number;
  snoozeCount: number;
  kind: "scheduled" | "test";
}

export function createAlarmStopTracker(options: { isOffline: () => boolean | null }) {
  const rings = new Map<string, Ring>();

  /** Returns the alarm_stopped properties for a `stopped` event, otherwise null. */
  function onEvent(event: NativeAlarmEvent): EventProperties<"alarm_stopped"> | null {
    if (event.type === "ringing") {
      const startedAtMs = Date.parse(event.ringing.startedAtUtc);
      rings.set(event.ringing.occurrenceId, {
        startedAtMs: Number.isFinite(startedAtMs) ? startedAtMs : Date.now(),
        snoozeCount: event.ringing.snoozeCount,
        kind: event.ringing.kind,
      });
      return null;
    }
    if (event.type === "snoozed") {
      const ring = rings.get(event.occurrenceId);
      if (ring) ring.snoozeCount = event.snoozeCount;
      return null;
    }
    if (event.type !== "stopped") return null;
    const ring = rings.get(event.occurrenceId) ?? null;
    rings.delete(event.occurrenceId);
    const stoppedAtMs = Date.parse(event.atUtc);
    const seconds =
      ring && Number.isFinite(stoppedAtMs) ? Math.max(0, Math.round((stoppedAtMs - ring.startedAtMs) / 1000)) : null;
    return {
      occurrence_kind: ring?.kind ?? null,
      stop_reason: event.reason,
      snooze_count: ring?.snoozeCount ?? null,
      seconds_ringing: seconds,
      offline: options.isOffline(),
    };
  }

  return { onEvent };
}
