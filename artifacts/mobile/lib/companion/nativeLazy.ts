/**
 * A React.lazy loader for code that needs a native module (Rive, through Nitro),
 * which never fails (pure, tested; no React Native imports).
 *
 * Why a probe before the import: Metro evaluates a dynamically imported module
 * inside its guarded require. If the module throws while it loads (Rive creates
 * Nitro objects at import, and Nitro throws when its native module isn't in the
 * build), Metro reports the error to the global handler as FATAL and the import
 * resolves to undefined, which React.lazy then rejects ("Lazy element type must
 * resolve to a class or function"). A try/catch around the import can't stop the
 * FATAL, so the module must not be imported at all when the native side is missing.
 *
 * `nativeLazyLoader` returns a loader that:
 * - resolves to the fallback without importing when `available()` is false (or throws);
 * - resolves to the fallback when the import rejects, or resolves to anything that
 *   isn't a component (the undefined case above);
 * - calls `onFallback(reason)` once per fallback, so the caller can stop retrying.
 */

/** A React component as React.lazy accepts it: a function, a class, or a memo/forwardRef object. */
export function isComponentType(value: unknown): boolean {
  if (typeof value === "function") return true;
  return typeof value === "object" && value !== null && "$$typeof" in value;
}

export type NativeLazyFallbackReason = "unavailable" | "import_failed" | "not_a_component";

export interface NativeLazyOptions<C> {
  /** True when the native module the code needs is in this build. Must not import it. */
  available: () => boolean;
  /** The dynamic import, e.g. () => import("./RiveCompanion"). */
  load: () => Promise<unknown>;
  /** What to render instead: the PNG stills, a message. */
  fallback: C;
  onFallback?: (reason: NativeLazyFallbackReason, error?: unknown) => void;
}

export function nativeLazyLoader<C>({ available, load, fallback, onFallback }: NativeLazyOptions<C>): () => Promise<{ default: C }> {
  const fall = (reason: NativeLazyFallbackReason, error?: unknown) => {
    try {
      onFallback?.(reason, error);
    } catch {
      // A failing callback never breaks the fallback.
    }
    return { default: fallback };
  };
  return async () => {
    let ok = false;
    try {
      ok = available();
    } catch (error) {
      return fall("unavailable", error);
    }
    if (!ok) return fall("unavailable");
    let mod: unknown;
    try {
      mod = await load();
    } catch (error) {
      return fall("import_failed", error);
    }
    const component = (mod as { default?: unknown } | null | undefined)?.default;
    return isComponentType(component) ? { default: component as C } : fall("not_a_component");
  };
}

/**
 * Whether Nitro (and, when it can tell, a Nitro hybrid object) is in this build,
 * from what React Native exposes without importing react-native-nitro-modules:
 * - `proxy`: `global.NitroModulesProxy`, set once Nitro has installed itself;
 * - `turboModule`: `TurboModuleRegistry.get("NitroModules")` (null when not linked).
 * When the proxy is installed and can answer `hasHybridObject`, the named hybrid
 * object must exist too (Rive registers `RiveFileFactory`).
 */
export function nitroAvailable(
  probe: { proxy: unknown; turboModule: unknown },
  hybridObject?: string,
): boolean {
  const proxy = probe.proxy as { hasHybridObject?: (name: string) => boolean } | null | undefined;
  if (proxy) {
    if (hybridObject && typeof proxy.hasHybridObject === "function") return proxy.hasHybridObject(hybridObject) === true;
    return true;
  }
  return probe.turboModule != null;
}
