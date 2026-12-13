import type { WordResult } from "./recital.ts";

export const METER_BARS = 25;

/** Already normalized by useVoiceRecorder. Keep only 2.5 seconds of levels in memory. */
export function nextLevels(previous: readonly number[], level: number): number[] {
  return [...previous.slice(1 - METER_BARS), Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0];
}

export function elapsedTime(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Send only the expected Scripture words and their marks to the in-memory results view. */
export function markedScripture(words: readonly WordResult[]): WordResult[] {
  return words.map(({ index, text, status }) => ({ index, text, status }));
}
