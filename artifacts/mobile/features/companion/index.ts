/**
 * The companion (BW-G2-06). Screens import from here only:
 * - `Companion`, `Scene`: the static stills (pose, expression, size; chapter, time of day)
 * - `CompanionView`: the live dove (reacts to app events)
 * - `useCompanionEvents`: send the contract's app events from any screen
 * - `registerCompanionRenderer`: where the Rive dove plugs in (see ./renderer)
 */
import { CompanionStill } from "./CompanionView";
import { markCompanionRendererFailed, registerCompanionRenderer } from "./renderer";
import { riveLazyLoader } from "./riveNative";

export { CompanionView, type CompanionViewProps } from "./CompanionView";
export { Companion, type CompanionProps } from "./Companion";
export { Scene, type SceneProps } from "./Scene";
export {
  COMPANION_ACCESSORIES,
  COMPANION_EXPRESSIONS,
  COMPANION_POSES,
  type CompanionAccessory,
  type CompanionExpression,
  type CompanionPose,
  type SceneChapter,
} from "@/lib/companion/companionArt";
export { useCompanionEvents, useCompanionValues } from "./hooks";
export { setQuietCelebrations } from "./companionStore";
export { registerCompanionRenderer, type CompanionRendererProps } from "./renderer";

// The Rive dove (needs the native runtime, #39): loaded lazily, stills on web and on any error.
// The probe runs before the import: a build without the Rive native module never evaluates
// RiveCompanion (that would be a FATAL error), and the loader always resolves to a component.
registerCompanionRenderer(riveLazyLoader(() => import("./RiveCompanion"), CompanionStill, markCompanionRendererFailed));
