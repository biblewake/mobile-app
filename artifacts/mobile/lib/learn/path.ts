/**
 * The Learn tab's unit path (BW-G2-07, DESIGN_DIRECTION §4.3): pure layout and
 * state, so `path.test.mjs` runs it in Node. The screens are in features/learn.
 *
 * Like Duolingo's path: passages are nodes in teaching order on a gentle
 * winding line. Every passage before the first unfinished one is done, that
 * one is current, and the rest are locked. Mastery is not shown here.
 */
import type { PassageRef } from "../contracts/ids.ts";

export type PathNodeState = "done" | "current" | "locked";

export interface PathNode {
  slug: string;
  /** 1-based, as in the content. */
  position: number;
  state: PathNodeState;
  /** Horizontal offset from the centre line, -1 to 1 (multiply by the swing width). */
  offset: number;
}

/** One full wave every six nodes: 0, 0.87, 0.87, 0, -0.87, -0.87, … */
export function nodeOffset(index: number): number {
  const value = Math.sin((index * Math.PI) / 3);
  return Math.abs(value) < 1e-9 ? 0 : Math.round(value * 100) / 100;
}

/**
 * Nodes for a unit's passages (in teaching order) given the passages the user
 * has finished. Order wins over the set: a passage after the current one is
 * locked even if it is somehow in `completed`, so the path is never out of order.
 */
export function pathNodes(passageSlugs: readonly string[], completed: ReadonlySet<string>): PathNode[] {
  let currentSeen = false;
  return passageSlugs.map((slug, index) => {
    let state: PathNodeState;
    if (currentSeen) state = "locked";
    else if (completed.has(slug)) state = "done";
    else {
      state = "current";
      currentSeen = true;
    }
    return { slug, position: index + 1, state, offset: nodeOffset(index) };
  });
}

/** True when every passage in the unit is done. */
export function unitComplete(nodes: readonly PathNode[]): boolean {
  return nodes.length > 0 && nodes.every((n) => n.state === "done");
}

export type PassageRefKey = "bible.ref.verse" | "bible.ref.range" | "bible.ref.chapters";

/**
 * The i18n key and values for a reference like "John 3:16", "Lamentations
 * 3:22–23" or "Romans 8:38–9:1". The template is a string per language, so
 * word order and punctuation can change; the book name is the caller's
 * `bible.books.<USFM>` string.
 */
export function passageRefMessage(
  ref: PassageRef,
  book: string,
): { key: PassageRefKey; values: Record<string, string | number> } {
  const base = { book, chapter: ref.chapter, verse: ref.verse };
  if (ref.endChapter !== undefined && ref.endChapter !== ref.chapter) {
    return { key: "bible.ref.chapters", values: { ...base, endChapter: ref.endChapter, endVerse: ref.endVerse ?? ref.verse } };
  }
  if (ref.endVerse !== undefined && ref.endVerse !== ref.verse) {
    return { key: "bible.ref.range", values: { ...base, endVerse: ref.endVerse } };
  }
  return { key: "bible.ref.verse", values: base };
}
