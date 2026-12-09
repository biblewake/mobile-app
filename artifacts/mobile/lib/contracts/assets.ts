// Asset registry, version 1.1.0 (draft). Ticket BW-G1-07, owner A4.
// Human-readable contract: docs/contracts/flight.md §9 ("Asset registry").
//
// Code refers to art only by asset id. Each id maps to bundled file paths, so
// placeholder art (D-004) can be replaced by the founder's art at the same
// paths with no code change, and anything missing degrades to a static image,
// then to a plain colour from the design tokens. Paths are relative to
// artifacts/mobile and are planned: the files arrive in G2 and later.
//
// Plain types and constants only (one type-only import), so Node can load this
// file directly in lib/contracts/flight.test.mjs. No value imports from other
// contracts: the test checks this registry against companion.ts and flight.ts.

import type { ColorRole } from "./tokens";
import type { StoryRelease } from "./flight";

export const ASSETS_CONTRACT_VERSION = "1.1.0";

/** `<group>.<name>[.<part>…]`, lower case, for example `companion.dove.rig` or `scene.ark`. */
export const ASSET_ID_PATTERN = /^[a-z]+(?:\.[a-z0-9_-]+)+$/;

/** The plates every scene is drawn in, back to front (design direction v2 §4.1). */
export const SCENE_LAYERS = ["sky", "sea", "far", "mid", "near"] as const;
export type SceneLayer = (typeof SCENE_LAYERS)[number];

interface AssetBase {
  release: StoryRelease;
  /** True until founder-approved art replaces the placeholder at the same paths. */
  placeholder: boolean;
}

/** A Rive file. The names inside it are fixed by the companion contract. */
export interface RiveAsset extends AssetBase {
  kind: "rive";
  file: string;
  artboard: string;
  stateMachine: string;
  viewModel: string;
  /** Static image asset id per persistent state; null shows nothing (the `away` state). */
  fallbacks: Readonly<Record<string, string | null>>;
}

/**
 * A layered scene: one image per layer, tinted by the app for the time of
 * day (no per-time files in Release 1). Missing layers are skipped; if every
 * layer is missing, the fallback image is drawn instead.
 */
export interface SceneAsset extends AssetBase {
  kind: "scene";
  layers: Readonly<Record<SceneLayer, string>>;
  /** A flattened static image of the whole scene, also used with Reduce Motion (no parallax). */
  fallbackAssetId: string;
}

/** A static image (PNG). If the file is missing, a plain shape in this token colour stands in; null draws nothing. */
export interface ImageAsset extends AssetBase {
  kind: "image";
  file: string;
  fallbackColorRole: ColorRole | null;
}

export type AssetEntry = RiveAsset | SceneAsset | ImageAsset;

const sceneLayers = (dir: string): Record<SceneLayer, string> => ({
  sky: `assets/scenes/${dir}/sky.png`,
  sea: `assets/scenes/${dir}/sea.png`,
  far: `assets/scenes/${dir}/far.png`,
  mid: `assets/scenes/${dir}/mid.png`,
  near: `assets/scenes/${dir}/near.png`,
});

const companionFallback = (state: string): ImageAsset => ({
  kind: "image",
  file: `assets/rive/fallback/dove-${state}.png`,
  fallbackColorRole: null,
  release: "R1",
  placeholder: false,
});

/**
 * Every asset id the app may use. Release 1 needs the R1 entries; P1 ids are
 * reserved now so content and code can name them before the art exists.
 */
export const ASSET_REGISTRY = {
  // ── Companion (the dove; companion contract §3.1 and §8) ──
  "companion.dove.rig": {
    kind: "rive",
    file: "assets/rive/dove.riv",
    artboard: "Companion",
    stateMachine: "CompanionMachine",
    viewModel: "CompanionVM",
    fallbacks: {
      idle: "companion.dove.fallback.idle",
      sleepy: "companion.dove.fallback.sleepy",
      sleeping: "companion.dove.fallback.sleeping",
      listening: "companion.dove.fallback.listening",
      ready: "companion.dove.fallback.ready",
      away: null,
    },
    release: "R1",
    placeholder: false,
  },
  "companion.dove.fallback.idle": companionFallback("idle"),
  "companion.dove.fallback.sleepy": companionFallback("sleepy"),
  "companion.dove.fallback.sleeping": companionFallback("sleeping"),
  "companion.dove.fallback.listening": companionFallback("listening"),
  "companion.dove.fallback.ready": companionFallback("ready"),

  // ── Scenes ──
  /** The Ark deck with the temporary nest (Release 1 Home and onboarding). */
  "scene.ark": { kind: "scene", layers: sceneLayers("ark"), fallbackAssetId: "scene.ark.fallback", release: "R1", placeholder: true },
  "scene.ark.fallback": {
    kind: "image",
    file: "assets/scenes/ark/fallback.png",
    fallbackColorRole: "bg.info",
    release: "R1",
    placeholder: true,
  },
  /** The temporary nest by the rail, on its own above the `near` plate (design direction v2 §8.9). */
  "scene.ark.nest": {
    kind: "image",
    file: "assets/scenes/ark/nest.png",
    fallbackColorRole: null,
    release: "R1",
    placeholder: true,
  },
  /** The deck with a coastline on the horizon, after land_discovered. */
  "scene.ark.land_in_view": {
    kind: "scene",
    layers: sceneLayers("ark-land-in-view"),
    fallbackAssetId: "scene.ark.land_in_view.fallback",
    release: "P1",
    placeholder: true,
  },
  "scene.ark.land_in_view.fallback": {
    kind: "image",
    file: "assets/scenes/ark-land-in-view/fallback.png",
    fallbackColorRole: "bg.info",
    release: "P1",
    placeholder: true,
  },
  "scene.first_shore": {
    kind: "scene",
    layers: sceneLayers("first-shore"),
    fallbackAssetId: "scene.first_shore.fallback",
    release: "P1",
    placeholder: true,
  },
  "scene.first_shore.fallback": {
    kind: "image",
    file: "assets/scenes/first-shore/fallback.png",
    fallbackColorRole: "bg.info",
    release: "P1",
    placeholder: true,
  },
  "scene.olive_grove": {
    kind: "scene",
    layers: sceneLayers("olive-grove"),
    fallbackAssetId: "scene.olive_grove.fallback",
    release: "P1",
    placeholder: true,
  },
  "scene.olive_grove.fallback": {
    kind: "image",
    file: "assets/scenes/olive-grove/fallback.png",
    fallbackColorRole: "bg.success",
    release: "P1",
    placeholder: true,
  },
  /** The permanent nest (a variant of the grove scene, addendum). */
  "scene.nest": { kind: "scene", layers: sceneLayers("nest"), fallbackAssetId: "scene.nest.fallback", release: "P1", placeholder: true },
  "scene.nest.fallback": {
    kind: "image",
    file: "assets/scenes/nest/fallback.png",
    fallbackColorRole: "bg.success",
    release: "P1",
    placeholder: true,
  },

  // ── Keepsake icons ──
  /** The intro flight's keepsake (design direction v2 §4.2 step 9). */
  "icon.keepsake.feather": {
    kind: "image",
    file: "assets/keepsakes/feather.png",
    fallbackColorRole: "bg.sunken",
    release: "R1",
    placeholder: true,
  },
  /** An Ark story keepsake (addendum: "Keepsakes: feather, sky sketch"). */
  "icon.keepsake.sky-sketch": {
    kind: "image",
    file: "assets/keepsakes/sky-sketch.png",
    fallbackColorRole: "bg.sunken",
    release: "R1",
    placeholder: true,
  },
  // No sound assets: the dove's dawn coo is P1 (D-018) and never replaces the native alarm sound.
} as const satisfies Record<string, AssetEntry>;

export type AssetId = keyof typeof ASSET_REGISTRY;

/** The companion rig for the configured species (companion contract `COMPANION_SPECIES`). */
export const COMPANION_RIG_ASSET_ID = "companion.dove.rig" satisfies AssetId;
