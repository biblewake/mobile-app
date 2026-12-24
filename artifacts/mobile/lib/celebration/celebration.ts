/**
 * Celebration rules (D-040): what each milestone looks, sounds and feels like, and which one leads
 * when several arrive together. Pure and dependency-free, so node --test covers it.
 *
 * Only confirmed server events become a CelebrationEvent. A pending or offline result never does.
 */
import type { ArtKey } from "../art/artRegistry.ts";

export const MILESTONES = [
  "lesson", "review", "confession_session", "routine", "wake_recited", "wake_declared",
  "streak_day", "streak_milestone", "streak_grace", "personal_best",
  "mastery", "retention", "pathway", "weekly_goal", "level_up", "mission", "friend_streak",
] as const;
export type Milestone = (typeof MILESTONES)[number];

export interface CelebrationEvent {
  /** The server's id for this result. It is celebrated once. */
  eventId: string;
  milestone: Milestone;
  /** The confirmed number to show ("7", "94%", "3/3"), if the milestone has one. */
  value?: string;
  /** What the number was before, for the count-up. Never guessed: leave it out when unknown. */
  previousValue?: string;
}

export const HAPTIC_PROFILES = {
  none: [],
  light: [{ at: 0, strength: "light" }],
  impact: [{ at: 1, strength: "medium" }],
  build: [{ at: 0, strength: "light" }, { at: 0.5, strength: "light" }, { at: 1, strength: "heavy" }],
  double: [{ at: 0.6, strength: "medium" }, { at: 1, strength: "heavy" }],
} as const satisfies Record<string, readonly { at: number; strength: "light" | "medium" | "heavy" }[]>;
export type HapticProfile = keyof typeof HAPTIC_PROFILES;

/** Sound cues by production key. None is delivered yet: a cue without a file is silent. */
export const SOUND_CUES = ["S02", "S04", "S06", "S08", "S09", "S10", "S11", "S12", "S13", "S14"] as const;
export type SoundCue = (typeof SOUND_CUES)[number];

export type CelebrationTheme = "sky" | "emerald" | "violet" | "indigo" | "forest" | "amber" | "calm";
/** Top and bottom of the stage behind the art, sampled from the Celebrations page. */
export const THEME_COLORS: Readonly<Record<CelebrationTheme, readonly [string, string]>> = {
  sky: ["#1684C3", "#12528C"],
  emerald: ["#08847B", "#0D5369"],
  violet: ["#6D55B3", "#513C8C"],
  indigo: ["#173871", "#23306D"],
  forest: ["#113F54", "#0A4D50"],
  amber: ["#FDBA36", "#F3771C"],
  calm: ["#DDF3FF", "#FFFCF7"],
};
/** Ink that stays readable over the whole stage. */
export function stageInk(theme: CelebrationTheme): "light" | "dark" {
  return theme === "amber" || theme === "calm" ? "dark" : "light";
}

/** More marks than this stop reading as a count, and stop fitting on a small phone. */
export const CHECK_MARKS_MAX = 7;
/**
 * The marks under the number: `done` ticks out of `total`. Empty when there is nothing sensible to
 * draw, so a bad or large count leaves the number to speak for itself.
 */
export function checkMarks(done: number, total: number): boolean[] {
  if (!Number.isInteger(done) || !Number.isInteger(total) || total < 1 || total > CHECK_MARKS_MAX || done < 0) return [];
  return Array.from({ length: total }, (_, i) => i < done);
}

export interface CelebrationSpec {
  /** 1 everyday, 2 milestone, 3 exceptional. The highest leads when results arrive together. */
  level: 1 | 2 | 3;
  /** Breaks a tie inside a level: the lower number leads. */
  order: number;
  theme: CelebrationTheme;
  art: ArtKey;
  sound: SoundCue | null;
  haptic: HapticProfile;
  /** When the art lands and when everything is at rest, in ms. */
  impactMs: number;
  settleMs: number;
}

export const CELEBRATIONS: Readonly<Record<Milestone, CelebrationSpec>> = {
  pathway: { level: 3, order: 1, theme: "forest", art: "C11-pathway", sound: "S11", haptic: "build", impactMs: 1050, settleMs: 1900 },
  mastery: { level: 2, order: 1, theme: "emerald", art: "C09-mastery", sound: "S10", haptic: "double", impactMs: 1100, settleMs: 1650 },
  streak_milestone: { level: 2, order: 2, theme: "amber", art: "C06-flame", sound: "S08", haptic: "build", impactMs: 1100, settleMs: 1600 },
  weekly_goal: { level: 2, order: 3, theme: "sky", art: "C09-mastery", sound: "S06", haptic: "build", impactMs: 900, settleMs: 1400 },
  retention: { level: 2, order: 4, theme: "indigo", art: "C09-mastery", sound: "S11", haptic: "impact", impactMs: 750, settleMs: 1400 },
  mission: { level: 2, order: 5, theme: "violet", art: "C15-shared-win", sound: "S12", haptic: "impact", impactMs: 750, settleMs: 1600 },
  friend_streak: { level: 2, order: 6, theme: "amber", art: "C06-flame", sound: "S12", haptic: "impact", impactMs: 1050, settleMs: 1500 },
  personal_best: { level: 2, order: 7, theme: "indigo", art: "C06-flame", sound: "S08", haptic: "impact", impactMs: 700, settleMs: 1200 },
  level_up: { level: 2, order: 8, theme: "violet", art: "M12-triumph", sound: "S04", haptic: "impact", impactMs: 800, settleMs: 1250 },
  wake_recited: { level: 1, order: 1, theme: "amber", art: "M12-triumph", sound: "S13", haptic: "impact", impactMs: 700, settleMs: 1300 },
  wake_declared: { level: 1, order: 2, theme: "violet", art: "M12-triumph", sound: "S14", haptic: "impact", impactMs: 350, settleMs: 900 },
  routine: { level: 1, order: 3, theme: "sky", art: "M12-triumph", sound: "S04", haptic: "impact", impactMs: 900, settleMs: 1350 },
  confession_session: { level: 1, order: 4, theme: "violet", art: "M12-triumph", sound: "S06", haptic: "impact", impactMs: 940, settleMs: 1450 },
  lesson: { level: 1, order: 5, theme: "sky", art: "M12-triumph", sound: "S04", haptic: "impact", impactMs: 580, settleMs: 1200 },
  review: { level: 1, order: 6, theme: "emerald", art: "C09-mastery", sound: "S02", haptic: "light", impactMs: 550, settleMs: 950 },
  streak_grace: { level: 1, order: 7, theme: "calm", art: "C06-flame", sound: "S09", haptic: "light", impactMs: 450, settleMs: 900 },
  streak_day: { level: 1, order: 8, theme: "calm", art: "C06-flame", sound: "S02", haptic: "light", impactMs: 220, settleMs: 550 },
};

export interface CelebrationPlan {
  lead: CelebrationEvent;
  /** The other new results, shown as facts under the lead. Never a second full screen. */
  alongside: CelebrationEvent[];
}

/** One screen for everything new, or null when there is nothing left to celebrate. */
export function planCelebration(events: readonly CelebrationEvent[], seen: ReadonlySet<string>): CelebrationPlan | null {
  const fresh = new Map<string, CelebrationEvent>();
  for (const event of events) if (!seen.has(event.eventId) && !fresh.has(event.eventId)) fresh.set(event.eventId, event);
  const [lead, ...alongside] = [...fresh.values()].sort((a, b) => {
    const x = CELEBRATIONS[a.milestone];
    const y = CELEBRATIONS[b.milestone];
    return y.level - x.level || x.order - y.order;
  });
  return lead ? { lead, alongside } : null;
}

export type Beat = "charge" | "settled";
/** Reduced motion and an alarm on screen both go straight to the result. */
export function firstBeat({ reducedMotion, alarmActive }: { reducedMotion: boolean; alarmActive: boolean }): Beat {
  return reducedMotion || alarmActive ? "settled" : "charge";
}

export const SEEN_MAX = 200;
/** Newest last, at most SEEN_MAX. */
export function rememberSeen(seen: readonly string[], ids: readonly string[]): string[] {
  return [...new Set([...seen, ...ids])].slice(-SEEN_MAX);
}
export function parseSeen(raw: string | null): string[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string").slice(-SEEN_MAX) : [];
  } catch {
    return [];
  }
}
