/**
 * Bundled art for the companion scene, by asset id (asset registry, assets.ts).
 * Metro needs literal require() calls, so the registry's paths are mirrored
 * here; lib/companion/companionAssets.test.mjs checks the two stay in step.
 */
import type { CompanionPersistentState } from "@/lib/contracts/companion";
import type { SceneLayer } from "@/lib/contracts/assets";

/** The companion's still per persistent state (`away` draws nothing). */
export const COMPANION_STILLS: Readonly<Record<Exclude<CompanionPersistentState, "away">, number>> = {
  idle: require("../../assets/rive/fallback/dove-idle.png"),
  sleepy: require("../../assets/rive/fallback/dove-sleepy.png"),
  sleeping: require("../../assets/rive/fallback/dove-sleeping.png"),
  listening: require("../../assets/rive/fallback/dove-listening.png"),
  ready: require("../../assets/rive/fallback/dove-ready.png"),
};

/** `scene.ark` plates, back to front (SCENE_LAYERS order). */
export const ARK_LAYERS: Readonly<Record<SceneLayer, number>> = {
  sky: require("../../assets/scenes/ark/sky.png"),
  sea: require("../../assets/scenes/ark/sea.png"),
  far: require("../../assets/scenes/ark/far.png"),
  mid: require("../../assets/scenes/ark/mid.png"),
  near: require("../../assets/scenes/ark/near.png"),
};

/** `scene.ark.fallback`: the flattened scene, also used with Reduce Motion. */
export const ARK_FALLBACK: number = require("../../assets/scenes/ark/fallback.png");

/** `scene.ark.nest`: the temporary nest, above the `near` plate. */
export const ARK_NEST: number = require("../../assets/scenes/ark/nest.png");

/**
 * Where things sit on the Ark plates' shared canvas (1440 × 3120, built by
 * scripts/art/build-ark-layers.py). Measured from near.png's alpha.
 */
export const ARK_CANVAS = {
  width: 1440,
  height: 3120,
  horizonY: 1781,
  /** The lowest canvas row the scene window shows: the rail and a strip of bulwark. */
  windowBottomY: 2560,
  /** The dove perches on the starboard rail, here. */
  perch: { x: 1150, y: 2452 },
  /**
   * The temporary nest rests on the starboard rail between the bow post and the
   * dove (the port side is under the flight chip).
   */
  nest: { centerX: 905, bottomY: 2392, width: 230 },
} as const;
