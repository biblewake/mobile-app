/**
 * Journey by Scripture-active days (D-031, D-033; settlement 1.8.0 `get_journey()`).
 * Pure and dependency-free (contract imports only), so node --test covers it.
 *
 * The server decides everything: which milestones are reached, the days counted, the
 * chapter states. This only shapes the server's answer for the screen (Figma page 03):
 * the chapter cards in story order, the current milestone's "x of y Scripture days",
 * reached milestones with their collectible, and unreleased chapters as "coming soon".
 */
import type { RegionKey } from "../contracts/flight.ts";
import type { JourneyChapter, JourneyChapterState, JourneyMilestone, JourneyState } from "../contracts/reward-settlement.ts";

/** `collectible.leaf` → the illustration id `leaf` (assets/illustrations/collectibles). */
export function collectibleArtId(rewardItemId: string | null): string | null {
  if (!rewardItemId) return null;
  const m = /^collectible\.([a-z0-9-]+)$/.exec(rewardItemId);
  return m ? m[1] : null;
}

/** The chapter's scene id for `<Scene chapter>`, and its art for a card thumbnail. */
export const CHAPTER_THUMB: Readonly<Record<RegionKey, string>> = {
  ark: "ark-with-nest",
  first_shore: "shore",
  olive_grove: "dove-in-nest",
};

export interface MilestoneView {
  milestone: string;
  titleKey: string;
  daysDone: number;
  daysRequired: number;
  /** 0..1, for the bar. */
  progress: number;
  /** Whole percent, for the label. */
  percent: number;
  reached: boolean;
  reachedAtUtc: string | null;
  /** The collectible's illustration id, or null. */
  collectible: string | null;
}

export type ChapterDisplay = "completed" | "current" | "upcoming" | "comingSoon";

export interface ChapterView {
  regionKey: RegionKey;
  /** 1-based, in story order. */
  number: number;
  titleKey: string;
  display: ChapterDisplay;
  /** The milestone in progress in this chapter (current chapter only). */
  current: MilestoneView | null;
  /** Reached milestones, in order, with their collectibles. */
  reached: MilestoneView[];
  /** All released milestones of the chapter, in order. */
  milestones: MilestoneView[];
  /** The previous chapter, for "After …" on upcoming cards. */
  afterTitleKey: string | null;
}

export interface JourneyView {
  activeDaysTotal: number;
  chapters: ChapterView[];
  /** Chapters started (completed or current), for "1 of 3 started". */
  startedCount: number;
  /** The milestone being worked towards, or null when every released one is reached. */
  next: (MilestoneView & { chapter: RegionKey }) | null;
  allReached: boolean;
}

export function milestoneView(m: JourneyMilestone): MilestoneView {
  const required = Math.max(0, m.daysRequired);
  const done = Math.min(Math.max(0, m.daysDone), required);
  const reached = m.reachedAtUtc !== null;
  const progress = reached ? 1 : required === 0 ? 0 : done / required;
  return {
    milestone: m.milestone,
    titleKey: m.titleKey,
    daysDone: reached ? required : done,
    daysRequired: required,
    progress,
    percent: Math.round(progress * 100),
    reached,
    reachedAtUtc: m.reachedAtUtc,
    collectible: collectibleArtId(m.rewardItemId),
  };
}

function display(state: JourneyChapterState): ChapterDisplay {
  return state === "locked_release" ? "comingSoon" : state;
}

export function journeyView(state: JourneyState): JourneyView {
  const chapters = [...state.chapters].sort((a, b) => a.position - b.position);
  let next: JourneyView["next"] = null;
  const views = chapters.map((c: JourneyChapter, i): ChapterView => {
    const milestones = [...c.milestones]
      .filter((m) => m.released)
      .sort((a, b) => a.position - b.position)
      .map(milestoneView);
    const current =
      c.state === "current"
        ? (milestones.find((m) => m.milestone === state.current) ?? milestones.find((m) => !m.reached) ?? null)
        : null;
    if (current && !next) next = { ...current, chapter: c.regionKey };
    return {
      regionKey: c.regionKey,
      number: i + 1,
      titleKey: c.titleKey,
      display: display(c.state),
      current,
      reached: milestones.filter((m) => m.reached),
      milestones,
      afterTitleKey: i > 0 ? chapters[i - 1].titleKey : null,
    };
  });
  return {
    activeDaysTotal: Math.max(0, state.activeDaysTotal),
    chapters: views,
    startedCount: views.filter((c) => c.display === "completed" || c.display === "current").length,
    next,
    allReached: next === null,
  };
}

/** Days still needed for the next milestone (0 when reached or none). */
export function daysToGo(next: Pick<MilestoneView, "daysDone" | "daysRequired"> | null): number {
  return next ? Math.max(0, next.daysRequired - next.daysDone) : 0;
}

/** A failed fetch must never show progress belonging to another account. */
export function savedJourney(userId: string | null, saved: { userId?: string; journey?: JourneyState } | null): JourneyState | null {
  return userId && userId === saved?.userId ? saved.journey ?? null : null;
}
