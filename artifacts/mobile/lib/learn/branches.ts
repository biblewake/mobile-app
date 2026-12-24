/**
 * The branches of the Scripture tree and what Memorize suggests next (V3, D-036). Pure, so
 * `branches.test.mjs` runs it in Node; the screens are in features/memorize.
 *
 * A branch is a pathway from the content data: every unit of the same pathway, in order. A new
 * pathway in the content is a new branch, with no code change, unless it is marked for Confess only. The tree is a catalogue. It never
 * grows, ranks or locks anything by XP.
 *
 * Numbers come from the server's learning history (progressView.ts). A lesson still waiting to
 * sync only moves the "next" passage along; it never counts as mastered, retained or due.
 */
import type { ContentBundle, Passage } from "../contracts/content-schema.ts";
import type { PassagePath } from "../contracts/ids.ts";
import type { LearnProgressView } from "./progressView.ts";
import {
  DEFAULT_MAX_REVIEWS,
  HOLD_NEW_AT_DUE,
  isDue,
  overdueDays,
  passageStatus,
  planDay,
  type LocalDate,
  type PassageProgress,
  type PassageStatus,
} from "./scheduler.ts";

export interface BranchPassage {
  bundle: ContentBundle;
  passage: Passage;
}

export interface Branch {
  /** The pathway slug. */
  slug: string;
  title: Readonly<Record<string, string>>;
  /** The first unit's slug, for the branch's link. */
  unit: string;
  /** Every passage of every unit, in teaching order. */
  passages: BranchPassage[];
}

/** Branches in pathway order. `bundles` must already be in pathway then unit order (the content store's order). */
export function branchesOf(bundles: readonly ContentBundle[]): Branch[] {
  const bySlug = new Map<string, Branch>();
  for (const bundle of bundles) {
    if (bundle.pathway.use === "confession") continue;
    let branch = bySlug.get(bundle.pathway.slug);
    if (!branch) {
      branch = { slug: bundle.pathway.slug, title: bundle.pathway.title, unit: bundle.unit.slug, passages: [] };
      bySlug.set(branch.slug, branch);
    }
    const passages = new Map(bundle.passages.map((p) => [p.slug, p]));
    for (const slug of bundle.unit.passages) {
      const passage = passages.get(slug);
      if (passage) branch.passages.push({ bundle, passage });
    }
  }
  return [...bySlug.values()].filter((b) => b.passages.length > 0);
}

/**
 * - `learned`: its lesson is settled
 * - `syncing`: its lesson is finished on this device and waits for the server
 * - `next`: the next one to learn on this branch
 * - `upcoming`: not learned yet. Never locked: the order is a suggestion.
 */
export type PassagePlace = "learned" | "syncing" | "next" | "upcoming";

export interface BranchRow extends BranchPassage {
  place: PassagePlace;
  status: PassageStatus;
  mastered: boolean;
  retained: boolean;
  due: boolean;
  /** Days until the next review, when one is scheduled after today. */
  reviewIn: number | null;
}

export function branchRows(branch: Branch, view: LearnProgressView, today: LocalDate): BranchRow[] {
  let nextSeen = false;
  return branch.passages.map((item) => {
    const path = item.passage.path;
    const p = view.byPath.get(path);
    let place: PassagePlace;
    if (p?.learnedOn) place = "learned";
    else if (view.finished.has(path)) place = "syncing";
    else if (nextSeen) place = "upcoming";
    else {
      place = "next";
      nextSeen = true;
    }
    const overdue = p ? overdueDays(p, today) : null;
    return {
      ...item,
      place,
      status: p ? passageStatus(p) : "new",
      mastered: !!p?.masteredOn,
      retained: !!p?.retainedOn,
      due: !!p && isDue(p, today),
      reviewIn: overdue !== null && overdue < 0 ? -overdue : null,
    };
  });
}

export interface BranchSummary {
  branch: Branch;
  total: number;
  mastered: number;
  /** Passages with a finished lesson, settled or syncing. */
  started: number;
  next: BranchPassage | null;
}

export function summarizeBranch(branch: Branch, view: LearnProgressView, today: LocalDate): BranchSummary {
  const rows = branchRows(branch, view, today);
  const next = rows.find((r) => r.place === "next");
  return {
    branch,
    total: rows.length,
    mastered: rows.filter((r) => r.mastered).length,
    started: rows.filter((r) => r.place === "learned" || r.place === "syncing").length,
    next: next ? { bundle: next.bundle, passage: next.passage } : null,
  };
}

const latestDay = (p: PassageProgress | undefined): string =>
  [p?.learnedOn, p?.lastScheduledOn, ...(p?.successDays ?? [])].reduce<string>((a, b) => (b && b > a ? b : a), "");

/**
 * The branch the user is on: the one practised most recently that still has something to learn,
 * else the first with something to learn, else the one practised most recently, else the first.
 * Starting a lesson on another branch is all it takes to switch.
 */
export function currentBranch(summaries: readonly BranchSummary[], view: LearnProgressView): BranchSummary | null {
  const ranked = summaries.map((s, index) => ({
    s,
    index,
    day: s.branch.passages.reduce((max, { passage }) => {
      const day = latestDay(view.byPath.get(passage.path));
      return day > max ? day : max;
    }, ""),
  }));
  ranked.sort((a, b) => Number(!!b.s.next) - Number(!!a.s.next) || b.day.localeCompare(a.day) || a.index - b.index);
  return ranked[0]?.s ?? null;
}

/** Why Memorize isn't offering a new passage: too many reviews waiting, or today's is done. */
export type NewPassagePause = "backlog" | "today" | null;

export type NextStep =
  /** Reviews are due; `count` of `due` fit in one session. */
  | { kind: "review"; count: number; due: number }
  /** So many are due that new passages wait. */
  | { kind: "backlog"; count: number; due: number }
  | { kind: "learn"; next: BranchPassage; branch: Branch }
  /** Today's new passage is learned: practising is optional. */
  | { kind: "practice" }
  /** Every passage in the app has been learned. */
  | { kind: "allLearned" };

export interface MemorizePlan {
  /** Unique passages mastered. Retained ones are part of these. */
  mastered: number;
  retained: number;
  due: number;
  /** Due reviews left after one session. */
  deferred: number;
  branches: BranchSummary[];
  current: BranchSummary | null;
  pause: NewPassagePause;
  step: NextStep;
}

export interface MemorizePlanInput {
  bundles: readonly ContentBundle[];
  view: LearnProgressView;
  edition: string;
  today: LocalDate;
}

/** The Memorize home: counts, the current branch and the one suggested next step. */
export function memorizePlan({ bundles, view, edition, today }: MemorizePlanInput): MemorizePlan {
  const branches = branchesOf(bundles).map((b) => summarizeBranch(b, view, today));
  const current = currentBranch(branches, view);
  const inContent = new Set<string>(branches.flatMap((s) => s.branch.passages.map((p) => p.passage.path)));
  const all = [...view.byPath.values()].filter((p) => p.edition === edition);
  // The current branch is taught first, then the others in order.
  const ordered = [...branches].sort((a, b) => Number(b === current) - Number(a === current));
  const order = ordered.flatMap((s) => s.branch.passages.map((p) => p.passage.path));
  const learnedToday =
    all.some((p) => p.learnedOn === today) || [...view.pendingLessons.values()].some((day) => day === today);

  const day = planDay({
    progress: all.filter((p) => inContent.has(p.passagePath)),
    // A lesson waiting to sync is not offered again.
    passageOrder: order.filter((path) => view.byPath.get(path)?.learnedOn || !view.finished.has(path)) as PassagePath[],
    edition,
    today,
    maxNewLessons: learnedToday ? 0 : 1,
  });
  const due = day.reviews.length + day.deferredReviews;
  const count = Math.min(due, DEFAULT_MAX_REVIEWS);
  const lesson = day.lesson && findPassage(branches, day.lesson.passagePath);

  let step: NextStep;
  if (due >= HOLD_NEW_AT_DUE) step = { kind: "backlog", count, due };
  else if (due > 0) step = { kind: "review", count, due };
  else if (lesson) step = { kind: "learn", ...lesson };
  else if (branches.some((s) => s.next)) step = { kind: "practice" };
  else step = { kind: "allLearned" };

  return {
    mastered: all.filter((p) => p.masteredOn).length,
    retained: all.filter((p) => p.masteredOn && p.retainedOn).length,
    due,
    deferred: day.deferredReviews,
    branches,
    current,
    pause: due >= HOLD_NEW_AT_DUE ? "backlog" : learnedToday ? "today" : null,
    step,
  };
}

function findPassage(branches: readonly BranchSummary[], path: string): { next: BranchPassage; branch: Branch } | null {
  for (const { branch } of branches) {
    const next = branch.passages.find((p) => p.passage.path === path);
    if (next) return { next, branch };
  }
  return null;
}
