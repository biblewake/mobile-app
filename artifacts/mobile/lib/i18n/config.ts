// Pure i18n configuration: no React Native or Expo imports, so the Node tests
// (lib/i18n.test.mjs) can load it directly. The app entry is ./index.ts.
// How to add strings and languages: docs/product/I18N.md.
import type { InitOptions, Resource } from "i18next";

/** The language every string exists in, and the one we fall back to. */
export const FALLBACK_LANGUAGE = "en";

export const DEFAULT_NAMESPACE = "common";

/**
 * Picks the first of the device's preferred languages that the app supports,
 * in the user's order of preference, or English.
 *
 * Matches the full tag first ("pt-BR"), then the language part ("pt").
 * Tags may use "-" or "_" and any case.
 */
export function resolveLanguage(
  deviceTags: readonly (string | null | undefined)[],
  supported: readonly string[],
): string {
  const byLowercase = new Map(supported.map((code) => [code.toLowerCase(), code]));
  for (const raw of deviceTags) {
    if (!raw) continue;
    const tag = raw.replace(/_/g, "-").toLowerCase();
    const exact = byLowercase.get(tag);
    if (exact) return exact;
    const base = byLowercase.get(tag.split("-")[0]);
    if (base) return base;
  }
  return FALLBACK_LANGUAGE;
}

/**
 * i18next options shared by the app and the tests. The supported languages are
 * exactly the ones registered in `resources`.
 */
export function buildI18nOptions(resources: Resource, language: string): InitOptions {
  return {
    resources,
    lng: language,
    fallbackLng: FALLBACK_LANGUAGE,
    supportedLngs: Object.keys(resources),
    ns: [DEFAULT_NAMESPACE],
    defaultNS: DEFAULT_NAMESPACE,
    // Resources are bundled, so init synchronously and have strings on the
    // first render.
    initAsync: false,
    // React already escapes rendered text.
    interpolation: { escapeValue: false },
    returnNull: false,
    returnEmptyString: false,
  };
}
