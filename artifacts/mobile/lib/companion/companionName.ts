/**
 * Which companion name to show after a `get_companion()` read (pure, tested).
 * `undefined` means the read failed (signed out, offline): keep the cached name.
 * `null` means the server has no companion: no name (screens show the default).
 */
export function resolveCompanionName(cached: string | null, server: string | null | undefined): string | null {
  if (server === undefined) return cached;
  const trimmed = server?.trim() ?? "";
  return trimmed === "" ? null : server;
}
