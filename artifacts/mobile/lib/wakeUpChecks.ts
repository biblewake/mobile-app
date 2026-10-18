export type WakeUpCheckType = "typing" | "math" | "devotional";

/** Old notification/deep-link markers are ignored, never treated as missions. */
export function isRetiredAlarmEvent(event?: { type?: unknown; alarmId?: unknown } | null) {
  const alarmId = event?.alarmId;
  return event?.type === "wakeup" ||
    (typeof alarmId === "string" &&
      (alarmId.endsWith("_wakeup") || alarmId.endsWith(":wakeup")));
}

export function normalizeWakeUpChecks(value: unknown): WakeUpCheckType[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is WakeUpCheckType =>
    item === "typing" || item === "math" || item === "devotional",
  ))];
}

interface CheckConfiguration {
  alarmType?: string;
  wakeUpCheckTypes?: unknown;
  wakeUpCheck?: boolean;
  wakeUpChecksConfigured?: boolean;
}

export function configuredWakeUpChecks(alarm: CheckConfiguration): WakeUpCheckType[] {
  const checks = normalizeWakeUpChecks(alarm.wakeUpCheckTypes);
  // Older migrations backfilled ['typing'] from the ten-minute follow-up flag.
  // That is not evidence that the user chose an immediate Typing mission.
  if (alarm.wakeUpChecksConfigured !== true && alarm.wakeUpCheck === true &&
      checks.length === 1 && checks[0] === "typing") return [];
  return checks;
}

export function checksForAlarm(alarm: CheckConfiguration): WakeUpCheckType[] {
  return alarm.alarmType === "normal"
    ? [] : configuredWakeUpChecks(alarm);
}

export function normalizeAlarmChecks<T extends CheckConfiguration>(alarm: T) {
  const { wakeUpCheck: _retired, ...current } = alarm;
  return {
    ...current,
    wakeUpCheckTypes: checksForAlarm(alarm),
    wakeUpChecksConfigured: true,
  };
}

export function wakeUpCheckSettingsForSave(
  alarmType: string,
  checks: unknown,
) {
  return {
    wakeUpCheckTypes: alarmType === "normal" ? [] : normalizeWakeUpChecks(checks),
    wakeUpChecksConfigured: true,
  };
}

/** Shared by ordinary saves and guest-to-account migration. */
export function wakeUpCheckRowSettings(alarm: CheckConfiguration) {
  return {
    wake_up_check: false, // Retired column retained for old-client compatibility.
    wake_up_check_types: checksForAlarm(alarm),
    wake_up_checks_configured: true,
  };
}
export function moveWakeUpCheck(checks: WakeUpCheckType[], index: number, delta: number) {
  const next = [...checks];
  const target = index + delta;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export interface CheckProgress {
  checks: WakeUpCheckType[];
  completed: WakeUpCheckType[];
  updatedAt: number;
}

// Only a valid prefix of this exact ordered configuration can be resumed.
export function restoredCheckCount(raw: unknown, checks: WakeUpCheckType[], now = Date.now()): number {
  if (!raw || typeof raw !== "object") return 0;
  const saved = raw as CheckProgress;
  if (!Array.isArray(saved.checks) || !Array.isArray(saved.completed) ||
      JSON.stringify(saved.checks) !== JSON.stringify(checks) ||
      !Number.isFinite(saved.updatedAt) || now < saved.updatedAt ||
      now - saved.updatedAt > 6 * 60 * 60 * 1000 ||
      saved.completed.length > checks.length ||
      !saved.completed.every((type, i) => checks[i] === type)) return 0;
  return saved.completed.length;
}

export function checkProgressKey(account: string, alarmId: string, date: Date, isTest: boolean) {
  // Test runs never reuse the live alarm's progress.
  return `@bible_wake_checks:${account}:${alarmId}:${date.getFullYear()}-${date.getMonth()}-${date.getDate()}${isTest ? `:test:${date.getTime()}` : ""}`;
}
