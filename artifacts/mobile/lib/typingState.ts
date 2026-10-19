export type CharStatus = "pending" | "correct" | "incorrect";

export interface TypedCell {
  index: number;
  expected: string;
  actual: string | null;
  status: CharStatus;
}

/** Clamp raw input to the target length (extra characters are discarded). */
export function clampTyped(target: string, typed: string): string {
  return Array.from(typed).slice(0, Array.from(target).length).join("");
}

/** Exact per-index comparison: spaces, punctuation and casing all count. */
export function getTypedCells(target: string, typed: string): TypedCell[] {
  const entered = Array.from(typed);
  return Array.from(target).map((expected, index) => {
    const actual = entered[index] ?? null;
    const status: CharStatus = actual === null ? "pending" : actual === expected ? "correct" : "incorrect";
    return { index, expected, actual, status };
  });
}

/** Group cell indexes into words; each trailing space belongs to the word before it. */
export function groupWordCells(target: string): number[][] {
  const groups: number[][] = [];
  let current: number[] = [];
  Array.from(target).forEach((ch, i) => {
    current.push(i);
    if (ch === " ") { groups.push(current); current = []; }
  });
  if (current.length) groups.push(current);
  return groups;
}

export function isExactMatch(target: string, typed: string): boolean {
  return typed.length === target.length && typed === target;
}

export function getProgress(target: string, typed: string): { entered: number; total: number } {
  const total = Array.from(target).length;
  return { entered: Math.min(Array.from(typed).length, total), total };
}
