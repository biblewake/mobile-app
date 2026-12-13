/**
 * The Memorize tab's Scripture path (G3.5, Figma Memorize Home V2 `35:2` and Memorization
 * Pathway `37:2`): pure state, so `memorizePath.test.mjs` runs it in Node. The screens are in
 * features/memorize.
 *
 * Passages are introduced in teaching order. Every passage before the first unfinished one is
 * introduced, that one is current, and the rest are upcoming. A check means "introduced", never
 * "memorized" (Figma note): how well a passage is known is a separate label from the scheduler's
 * status (decision Q1), and a due review is its own flag, independent of the status.
 */
import type { PassageStatus } from "./scheduler.ts";

export type PathPlace = "introduced" | "current" | "upcoming";

/** What a row shows beside its reference (Figma row symbols retained / review / current / upcoming). */
export type RowDetail = "review" | "memorized" | "retained" | "learning" | "practicing" | "current" | "upcoming";

export interface PathRow {
  slug: string;
  /** 1-based, as in the content. */
  position: number;
  place: PathPlace;
  /** The scheduler's status; `new` for passages never practised. */
  status: PassageStatus;
  /** True when a review is due today or overdue. Only introduced passages can be due. */
  due: boolean;
  detail: RowDetail;
}

export interface PathInput {
  /** Passage slugs in teaching order. */
  slugs: readonly string[];
  /** Slugs with a settled lesson. Queued lessons cannot advance the count. */
  introduced: ReadonlySet<string>;
  /** The scheduler status per slug; missing means `new`. */
  status: ReadonlyMap<string, PassageStatus>;
  /** Slugs with a review due today. */
  due: ReadonlySet<string>;
}

/**
 * The rows of a unit's path. Order wins over the sets: a passage after the current one is
 * upcoming even if it is somehow introduced, so the path is never out of order.
 */
export function pathRows({ slugs, introduced, status, due }: PathInput): PathRow[] {
  let currentSeen = false;
  return slugs.map((slug, index) => {
    let place: PathPlace;
    if (currentSeen) place = "upcoming";
    else if (introduced.has(slug)) place = "introduced";
    else {
      place = "current";
      currentSeen = true;
    }
    const s = status.get(slug) ?? "new";
    const isDue = place === "introduced" && due.has(slug);
    return { slug, position: index + 1, place, status: s, due: isDue, detail: rowDetail(place, s, isDue) };
  });
}

function rowDetail(place: PathPlace, status: PassageStatus, due: boolean): RowDetail {
  if (place !== "introduced") return place;
  if (due) return "review";
  if (status === "retained" || status === "memorized" || status === "practicing") return status;
  return "learning";
}

/** The current row, or null when every passage is introduced. */
export function currentRow(rows: readonly PathRow[]): PathRow | null {
  return rows.find((r) => r.place === "current") ?? null;
}

/** How many passages are introduced. */
export function introducedCount(rows: readonly PathRow[]): number {
  return rows.filter((r) => r.place === "introduced").length;
}

/**
 * The rows Memorize Home shows inline (Figma V2): up to two introduced passages before the
 * current one, the current one, and the next upcoming one. With everything introduced, the
 * last three. "View all" opens the full path.
 */
export function homeWindow(rows: readonly PathRow[]): PathRow[] {
  const index = rows.findIndex((r) => r.place === "current");
  if (index < 0) return rows.slice(-3);
  return rows.slice(Math.max(0, index - 2), index + 2);
}

/** Share of passages introduced, 0 to 1. */
export function introducedShare(rows: readonly PathRow[]): number {
  return rows.length === 0 ? 0 : introducedCount(rows) / rows.length;
}

/** The i18n key of a status label (decision Q1): practicing reads "Familiar". */
export function statusLabelKey(status: PassageStatus): `memorize.status.${PassageStatus}` {
  return `memorize.status.${status}`;
}
