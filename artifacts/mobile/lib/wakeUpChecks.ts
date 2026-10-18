export type WakeUpCheckType = "typing" | "math" | "devotional";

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

export function checksForAlarm(alarm: CheckConfiguration, isFollowUp = false): WakeUpCheckType[] {
  return alarm.alarmType === "normal" || isFollowUp
    ? [] : configuredWakeUpChecks(alarm);
}

export function normalizeAlarmChecks<T extends CheckConfiguration>(alarm: T) {
  return { ...alarm, wakeUpCheckTypes: configuredWakeUpChecks(alarm) };
}

export function wakeUpCheckSettingsForSave(
  existing: { wakeUpCheck?: boolean } | null | undefined,
  alarmType: string,
  checks: unknown,
) {
  return {
    // Never remove an existing follow-up while editing unrelated alarm fields.
    wakeUpCheck: existing?.wakeUpCheck ?? false,
    wakeUpCheckTypes: alarmType === "normal" ? [] : normalizeWakeUpChecks(checks),
    wakeUpChecksConfigured: true,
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
