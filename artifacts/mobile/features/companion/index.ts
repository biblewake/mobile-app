/**
 * The companion and flights (BW-G2-06). Screens import from here only:
 * - `CompanionScene`: Home's living scene (A5 renders it in the scene slot)
 * - `CompanionView`: the live dove (reacts to app events), for other screens
 * - `Companion`, `Scene`: the static stills (pose, expression, size; chapter, time of day)
 * - `useFlight`: the flight chip state and start/claim, for Home's Next Step card
 * - `useCompanionEvents`: send the contract's app events from any screen
 * - `MeetCompanionStep`, `IntroFlightStep`: the onboarding steps A5's routes render
 * - `FlightReturnScreen`: the flight return (`adventure.return`); `KeepsakeCard`
 * - `useCompanionName`: the companion's name (get_companion, cached), null for the default
 * - `registerCompanionRenderer`: where the Rive dove plugs in (see ./renderer)
 */
import { CompanionStill } from "./CompanionView";
import { markCompanionRendererFailed, registerCompanionRenderer } from "./renderer";
import { riveLazyLoader } from "./riveNative";

export { CompanionScene, type CompanionSceneProps } from "./CompanionScene";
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
export { useCompanionEvents, useCompanionValues, useFlight, type UseFlightResult } from "./hooks";
export { setQuietCelebrations } from "./companionStore";
export { setCompanionSources, type LoadHomeState, type SettleAdventureStep } from "./sources";
export { IntroFlightStep, MeetCompanionStep, type IntroFlightStepProps, type MeetCompanionStepProps } from "./OnboardingSteps";
export { registerCompanionRenderer, type CompanionRendererProps } from "./renderer";
export { FlightReturnScreen, type FlightReturnScreenProps } from "./FlightReturnScreen";
export { KeepsakeCard, type KeepsakeCardProps } from "./KeepsakeCard";
export { refreshCompanionName, setCompanionNameCache, useCompanionName } from "./companionName";

// The Rive dove (needs the native runtime, #39): loaded lazily, stills on web and on any error.
// The probe runs before the import: a build without the Rive native module never evaluates
// RiveCompanion (that would be a FATAL error), and the loader always resolves to a component.
registerCompanionRenderer(riveLazyLoader(() => import("./RiveCompanion"), CompanionStill, markCompanionRendererFailed));
