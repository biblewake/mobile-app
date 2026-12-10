/**
 * Whether this build has the Rive native runtime (@rive-app/react-native on
 * Nitro), checked without importing either package: importing them in a build
 * without the native module is a FATAL error (see lib/companion/nativeLazy).
 *
 * Every lazy import of code that uses @rive-app/react-native goes through
 * `riveLazyLoader`, which resolves to the given fallback whenever the module is
 * missing, the import fails, or it resolves to no component.
 */
import { Platform, TurboModuleRegistry } from "react-native";

import { nativeLazyLoader, nitroAvailable, type NativeLazyFallbackReason } from "@/lib/companion/nativeLazy";

/** The hybrid object @rive-app/react-native creates first (RiveFile.ts). */
const RIVE_HYBRID_OBJECT = "RiveFileFactory";

export function riveNativeAvailable(): boolean {
  if (Platform.OS === "web") return false;
  return nitroAvailable(
    {
      proxy: (globalThis as { NitroModulesProxy?: unknown }).NitroModulesProxy,
      turboModule: TurboModuleRegistry.get("NitroModules"),
    },
    RIVE_HYBRID_OBJECT,
  );
}

/** What the probe sees, for the dev screen (which client is this, and is Nitro in it?). */
export function riveNativeDiagnostics(): Record<string, string> {
  const proxy = (globalThis as { NitroModulesProxy?: { hasHybridObject?: (n: string) => boolean } }).NitroModulesProxy;
  let turbo = "error";
  try {
    turbo = TurboModuleRegistry.get("NitroModules") ? "found" : "missing";
  } catch {
    // keep "error"
  }
  let hybrid = "unknown";
  try {
    if (typeof proxy?.hasHybridObject === "function") hybrid = proxy.hasHybridObject(RIVE_HYBRID_OBJECT) ? "found" : "missing";
  } catch {
    hybrid = "error";
  }
  return {
    platform: Platform.OS,
    "NitroModules turbo module": turbo,
    "NitroModulesProxy installed": proxy ? "yes" : "no",
    [RIVE_HYBRID_OBJECT]: hybrid,
    "Expo Go": (globalThis as { expo?: { modules?: { ExpoGo?: unknown } } }).expo?.modules?.ExpoGo ? "yes" : "no",
  };
}

export function riveLazyLoader<C>(
  load: () => Promise<unknown>,
  fallback: C,
  onFallback?: (reason: NativeLazyFallbackReason, error?: unknown) => void,
): () => Promise<{ default: C }> {
  return nativeLazyLoader({
    available: riveNativeAvailable,
    load,
    fallback,
    onFallback: (reason, error) => {
      if (__DEV__) console.warn(`[companion] Rive unavailable (${reason}); drawing the stills.`, error ?? "");
      onFallback?.(reason, error);
    },
  });
}
