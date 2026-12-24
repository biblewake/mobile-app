import type { WakeUpCheckType } from "../wakeUpChecks.ts";
import type { AlarmVerseChoice } from "../learn/alarmVerses.ts";
import { refKey, searchAlarmVerses } from "../learn/alarmVerses.ts";

export const checkOrder = ["typing", "math", "devotional"] as const;

export function toggleCheck(selected: readonly WakeUpCheckType[], changed: WakeUpCheckType) {
  return checkOrder.filter((check) => selected.includes(check) !== (changed === check));
}

export function repeatDays(alarm?: { days: boolean[]; scheduleType?: string } | null): boolean[] {
  if (!alarm) return [false, true, true, true, true, true, false];
  return Array.from({ length: 7 }, (_, index) => alarm.scheduleType !== "one-time" && !!alarm.days[index]);
}

/** The repeat choices offered as one tap (Sunday first, as alarms are saved). No day means once. */
export const REPEAT_PRESETS = {
  weekdays: [false, true, true, true, true, true, false],
  everyDay: [true, true, true, true, true, true, true],
  once: [false, false, false, false, false, false, false],
} as const;
export type RepeatPreset = keyof typeof REPEAT_PRESETS;

/** The preset these days match, or null for a custom week. */
export function repeatPreset(days: readonly boolean[]): RepeatPreset | null {
  const keys = Object.keys(REPEAT_PRESETS) as RepeatPreset[];
  return keys.find((key) => REPEAT_PRESETS[key].every((on, i) => on === !!days[i])) ?? null;
}

/** Accept compact book prefixes, canonical codes, ranges and whitespace in addition to text search. */
export function editorSearch(
  choices: readonly AlarmVerseChoice[],
  query: string,
  format: (ref: AlarmVerseChoice["ref"]) => string,
) {
  const matches = new Set(searchAlarmVerses(choices, query, format));
  const key = refKey(query).replaceAll(".", "");
  return choices.filter((choice) => {
    if (matches.has(choice)) return true;
    const ref = refKey(format(choice.ref));
    const parts = ref.match(/^([1-3]?[^0-9]+)([0-9].*)$/);
    if (!parts) return false;
    const [, book, numbers] = parts;
    if ((choice.ref.book.toLowerCase() + numbers).startsWith(key)) return true;
    const prefix = key.match(/^([1-3]?[^0-9]+)([0-9].*)$/);
    return !!prefix && book.startsWith(prefix[1]) && numbers.startsWith(prefix[2]);
  });
}
