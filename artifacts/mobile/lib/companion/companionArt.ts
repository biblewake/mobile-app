/**
 * The companion and scene stills from the founder's Figma library (G3.5, D-028).
 * Pure and dependency-free (contract imports only), so node --test covers it.
 *
 * Screens describe the dove by **pose**, **expression**, **stage** and an optional
 * **accessory**, never by file. Today that resolves to a still (`illustrations/…`);
 * later a Rive or animated renderer takes the same props, so screens don't change.
 *
 * The library doesn't draw every combination (expressions exist only for some
 * poses, and the fledgling has three poses), so `companionArtFor` always falls back
 * to the nearest drawn still. Every result is an asset in
 * assets/illustrations/manifest.json (tested).
 */
import type {
  CompanionGrowthStage,
  CompanionInputTrigger,
  CompanionPersistentState,
  CompanionTimeOfDay,
} from "../contracts/companion.ts";
import type { RegionKey } from "../contracts/flight.ts";

export const COMPANION_POSES = [
  "standing",
  "wingsSlightlyOpen",
  "wingsOpen",
  "waving",
  "facingLeft",
  "facingRight",
  "wingsOpenLeft",
  "wingsOpenRight",
  "holdingBranch",
  "flying",
  "mascot",
] as const;
export type CompanionPose = (typeof COMPANION_POSES)[number];

export const COMPANION_EXPRESSIONS = ["neutral", "happy", "curious", "grumpy", "sleepy"] as const;
export type CompanionExpression = (typeof COMPANION_EXPRESSIONS)[number];

/** Art stages. The library has the fledgling and the dove; there is no adult art yet. */
export const COMPANION_ART_STAGES = ["fledgling", "dove"] as const;
export type CompanionArtStage = (typeof COMPANION_ART_STAGES)[number];

export const COMPANION_ACCESSORIES = ["scarf", "bandana", "bow-tie", "flower-crown", "explorer-hat"] as const;
export type CompanionAccessory = (typeof COMPANION_ACCESSORIES)[number];

/** An illustration id: the file `assets/illustrations/<folder>/<id>.webp` (manifest `id`). */
export type IllustrationId = string;

/** Growth stage 0 is the fledgling; 1–3 use the dove art (D-012: one dove; adult art is a gap). */
export function artStageForGrowth(stage: CompanionGrowthStage): CompanionArtStage {
  return stage === 0 ? "fledgling" : "dove";
}

/** Drawn stills: pose → expression → asset. `neutral` is the pose's default face. */
const DOVE: Readonly<Record<CompanionPose, Partial<Record<CompanionExpression, IllustrationId>>>> = {
  standing: {
    neutral: "dove-front-wings-closed",
    curious: "dove-front-curious",
    grumpy: "dove-front-grumpy",
    sleepy: "dove-front-sleepy",
  },
  wingsSlightlyOpen: { neutral: "dove-front-wings-slightly-open" },
  wingsOpen: { neutral: "dove-front-wings-open", happy: "dove-front-wings-open-happy" },
  waving: { neutral: "dove-waving" },
  facingLeft: { neutral: "dove-left-facing" },
  facingRight: { neutral: "dove-right-facing" },
  wingsOpenLeft: { neutral: "dove-left-wings-open", happy: "dove-left-wings-open-happy" },
  wingsOpenRight: { neutral: "dove-right-wings-open" },
  holdingBranch: { neutral: "dove-front-olive-branch" },
  flying: { neutral: "dove-flying-olive-branch" },
  mascot: { neutral: "dove-mascot" },
};

const FLEDGLING: Readonly<Partial<Record<CompanionPose, IllustrationId>>> = {
  standing: "fledgling-front-wings-closed",
  waving: "fledgling-waving",
  holdingBranch: "fledgling-front-olive-branch",
};

/**
 * When an expression isn't drawn for a pose, the face matters more than the
 * wings: grumpy, sleepy and curious move to the standing pose; happy moves to
 * the open wings.
 */
const EXPRESSION_HOME: Readonly<Record<Exclude<CompanionExpression, "neutral">, CompanionPose>> = {
  happy: "wingsOpen",
  curious: "standing",
  grumpy: "standing",
  sleepy: "standing",
};

export interface CompanionArtRequest {
  pose?: CompanionPose;
  expression?: CompanionExpression;
  stage?: CompanionArtStage;
}

export interface CompanionArt {
  id: IllustrationId;
  /** What was actually drawn, after fallbacks. */
  pose: CompanionPose;
  expression: CompanionExpression;
  stage: CompanionArtStage;
}

export function companionArtFor({ pose = "standing", expression = "neutral", stage = "dove" }: CompanionArtRequest): CompanionArt {
  if (stage === "fledgling") {
    // Three fledgling stills, one face. Waving and the branch keep their pose; the rest stand.
    const drawn: CompanionPose = pose in FLEDGLING ? pose : "standing";
    return { id: FLEDGLING[drawn] as IllustrationId, pose: drawn, expression: "neutral", stage };
  }
  const exact = DOVE[pose][expression];
  if (exact) return { id: exact, pose, expression, stage };
  if (expression !== "neutral") {
    const home = EXPRESSION_HOME[expression];
    const moved = DOVE[home][expression];
    if (moved) return { id: moved, pose: home, expression, stage };
  }
  return { id: DOVE[pose].neutral as IllustrationId, pose, expression: "neutral", stage };
}

/**
 * The still for each persistent state of the companion contract (§3.6). `away` draws
 * nothing (null), as before.
 */
export const POSE_FOR_STATE: Readonly<Record<CompanionPersistentState, { pose: CompanionPose; expression: CompanionExpression } | null>> = {
  idle: { pose: "standing", expression: "neutral" },
  sleepy: { pose: "standing", expression: "sleepy" },
  sleeping: { pose: "standing", expression: "sleepy" },
  listening: { pose: "standing", expression: "curious" },
  ready: { pose: "wingsSlightlyOpen", expression: "neutral" },
  away: null,
};

/** The still a one-shot reaction holds for a moment (the stills renderer's key frame). */
export const POSE_FOR_TRIGGER: Readonly<Record<CompanionInputTrigger, { pose: CompanionPose; expression: CompanionExpression }>> = {
  arrive: { pose: "flying", expression: "neutral" },
  wake: { pose: "wingsSlightlyOpen", expression: "neutral" },
  greet: { pose: "waving", expression: "neutral" },
  cheer: { pose: "wingsOpen", expression: "happy" },
  encourage: { pose: "waving", expression: "neutral" },
  celebrate: { pose: "wingsOpen", expression: "happy" },
  grow: { pose: "wingsOpen", expression: "happy" },
  lookAround: { pose: "standing", expression: "curious" },
  takeOff: { pose: "wingsOpen", expression: "neutral" },
  returnHome: { pose: "flying", expression: "neutral" },
};

// ── Scenes ───────────────────────────────────────────────────────────────────

/** A story chapter's scene (D-031: chapters, the regions of the flight contract). */
export type SceneChapter = RegionKey;

export interface SceneArt {
  /** Full-bleed backdrop, drawn with `cover`. */
  backdrop: IllustrationId;
  /** Separable props drawn over the backdrop (the nest on the Ark, the olive tree in the grove). */
  props: readonly IllustrationId[];
  /** The time-of-day sky symbols, drawn small in the sky. */
  sky: readonly IllustrationId[];
  /** Release of the chapter's art: the Ark is Release 1, the others P1. */
  release: "R1" | "P1";
}

const SKY: Readonly<Record<CompanionTimeOfDay, readonly IllustrationId[]>> = {
  morning: ["morning-sun", "cloud-strip"],
  day: ["bright-sun", "cloud-bigger"],
  evening: ["evening-sun", "cloud-strip"],
  night: ["moon", "star"],
};

export function sceneArtFor(chapter: SceneChapter, timeOfDay: CompanionTimeOfDay): SceneArt {
  switch (chapter) {
    case "ark":
      return { backdrop: "ark-no-nest", props: ["nest"], sky: SKY[timeOfDay], release: "R1" };
    case "first_shore":
      return { backdrop: "shore", props: [], sky: SKY[timeOfDay], release: "P1" };
    case "olive_grove":
      return { backdrop: "mountains", props: ["olive-tree-no-nest"], sky: SKY[timeOfDay], release: "P1" };
  }
}
