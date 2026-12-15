import type { Alarm } from "../../context/AlarmContext";

/** Stored as one value so an interrupted write cannot pair old alarms with a new owner. */
export function encodeRecoveryCache(owner: string | null, alarms: readonly Alarm[]) {
  return JSON.stringify({ owner, alarms });
}

/** Never infer ownership of an old unscoped array. A successful load replaces it.
 * This cache is supplemental to native reconciliation and never cancels alarms. */
export function readRecoveryCache(raw: string | null, owner: string | null | undefined): Alarm[] {
  if (!raw || owner === undefined) return [];
  try {
    const cache = JSON.parse(raw);
    if (cache?.owner !== owner || !Array.isArray(cache.alarms)) return [];
    return cache.alarms.filter((alarm: Alarm) => alarm?.enabled === true && typeof alarm.id === "string");
  } catch {
    return [];
  }
}
