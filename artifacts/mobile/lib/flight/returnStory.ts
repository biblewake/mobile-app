/**
 * The flight return screen (design direction v2 §4.8, flight contract §7–§9):
 * which story, keepsake and Scripture link a returned run shows, the screen's
 * beats, and what a claim's outcome means for the screen.
 *
 * Pure and dependency-free (contract imports only), so node --test covers it.
 * The run says which template was reserved at start (`templateId`, `templateVersion`);
 * the story content comes from the bundled story fixture. Missing content is never an
 * error (invariant 10): an unknown template still returns, with generic text and the
 * run's keepsake if it has one.
 */
import type {
  FlightNotEligibleReason,
  FlightRun,
  Keepsake,
  RegionKey,
  StoryMilestone,
  StoryScriptureLink,
  StoryTemplate,
} from "../contracts/flight.ts";

/** The parts of the story fixture the return screen reads. */
export interface StoryContent {
  regions: readonly { regionKey: RegionKey; sceneAssetId: string }[];
  templates: readonly Pick<
    StoryTemplate,
    "templateId" | "version" | "textKeys" | "artAssetId" | "rewardItemId" | "scriptureLink" | "milestone"
  >[];
  keepsakes: readonly Keepsake[];
}

export interface ReturnStory {
  titleKey: string;
  storyKey: string;
  /** The scene plate behind the landing (`scene.<region>`). */
  sceneAssetId: string;
  keepsake: Keepsake | null;
  /** Shown below the keepsake, apart from the story (rule 8). Only reviewed links exist. */
  scriptureLink: StoryScriptureLink | null;
  milestone: StoryMilestone | null;
}

/** Text for a template the app doesn't have (a newer server, a retired version). */
export const RETURN_FALLBACK_KEYS = { title: "story.fallback.title", story: "story.fallback.story" } as const;

/**
 * The story a run shows. The exact reserved version wins; otherwise the latest bundled
 * version of the same template; otherwise the generic text. The keepsake is the run's
 * (`rewardItemId`, set at claim) when known, else the template's.
 */
export function returnStoryFor(
  run: Pick<FlightRun, "templateId" | "templateVersion" | "regionKey" | "rewardItemId" | "milestone">,
  content: StoryContent,
): ReturnStory {
  const versions = content.templates.filter((t) => t.templateId === run.templateId);
  const template =
    versions.find((t) => t.version === run.templateVersion) ??
    [...versions].sort((a, b) => b.version - a.version)[0] ??
    null;
  const region = content.regions.find((r) => r.regionKey === run.regionKey);
  const itemId = run.rewardItemId ?? template?.rewardItemId ?? null;
  return {
    titleKey: template?.textKeys.title ?? RETURN_FALLBACK_KEYS.title,
    storyKey: template?.textKeys.story ?? RETURN_FALLBACK_KEYS.story,
    sceneAssetId: region?.sceneAssetId ?? template?.artAssetId ?? `scene.${run.regionKey}`,
    keepsake: itemId ? (content.keepsakes.find((k) => k.itemId === itemId) ?? null) : null,
    scriptureLink: template?.scriptureLink?.reviewed ? template.scriptureLink : null,
    milestone: run.milestone ?? template?.milestone ?? null,
  };
}

/** The return's beats. Release 1 has no choices (D-019): landing, then the keepsake. */
export type ReturnBeat = "landing" | "keepsake" | "done";

export function nextReturnBeat(beat: ReturnBeat, event: "continue" | "done"): ReturnBeat {
  if (beat === "landing" && event === "continue") return "keepsake";
  if (beat === "keepsake" && event === "done") return "done";
  return beat;
}

/**
 * What the screen does with a claim's outcome:
 * - `show`: claimed (or replayed, or already claimed from another session): show the keepsake.
 * - `waiting`: saved offline, or not back yet by server time: show the story, say it syncs.
 * - `close`: nothing to claim (another device claimed it, or no such run): back to Home.
 */
export type ClaimView = "show" | "waiting" | "close";

export function claimView(
  outcome:
    | { status: "settled" }
    | { status: "pending" }
    | { status: "rejected"; error: string; notEligibleReason?: FlightNotEligibleReason | null; retryable: boolean },
): ClaimView {
  if (outcome.status === "settled") return "show";
  if (outcome.status === "pending") return "waiting";
  if (outcome.retryable) return "waiting";
  if (outcome.error === "not_eligible" && outcome.notEligibleReason === "already_claimed") return "show";
  if (outcome.error === "not_eligible" && outcome.notEligibleReason === "not_returned_yet") return "waiting";
  return "close";
}
