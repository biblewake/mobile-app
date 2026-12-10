/**
 * The companion's renderer slot. CompanionView draws the stills unless a
 * renderer is registered here; a registered renderer is loaded with
 * React.lazy and mounted inside an error boundary, with the stills shown
 * while it loads and after any error.
 *
 * Why a slot and not an import: @rive-app/react-native creates native objects
 * as soon as it is imported, and expo-router loads every route at start, so a
 * top-level import crashes any build without the native module (Expo Go, an
 * older dev build). The Rive renderer (features/companion/RiveCompanion.tsx)
 * lands with the native runtime (#39) and registers itself in index.ts as
 *   registerCompanionRenderer(() => import("./RiveCompanion"));
 * Until then every build draws the stills, with no change to callers.
 *
 * A renderer receives the store's commands (companionStore.onCommand: write
 * values, then fire the trigger, in the same tick) and reports the output
 * triggers (companionStore.emitOutput), as the stills do.
 */
import { lazy, useSyncExternalStore, type ComponentType, type LazyExoticComponent } from "react";
import { Platform } from "react-native";

export interface CompanionRendererProps {
  /** The view is a square of this size, in points. */
  size: number;
}

type Renderer = LazyExoticComponent<ComponentType<CompanionRendererProps>>;

let renderer: Renderer | null = null;
let failed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Register the renderer's lazy loader (once, at module load). Web never uses it. */
export function registerCompanionRenderer(load: () => Promise<{ default: ComponentType<CompanionRendererProps> }>): void {
  if (Platform.OS === "web") return;
  renderer = lazy(load);
  failed = false;
  notify();
}

/** A renderer threw: every CompanionView uses the stills for the rest of this run. */
export function markCompanionRendererFailed(): void {
  if (failed) return;
  failed = true;
  notify();
}

/** The renderer to mount, or null for the stills. */
export function useCompanionRenderer(): Renderer | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (failed ? null : renderer),
  );
}
