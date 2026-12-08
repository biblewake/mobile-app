// App i18n entry. Imported once, for its side effect, by app/_layout.tsx.
// Use strings with `const { t } = useTranslation();` from react-i18next.
// How to add strings and languages: docs/product/I18N.md.

// Hermes may lack Intl.PluralRules, without which i18next silently picks the
// wrong plural form. This polyfill installs itself only when it is missing.
import "intl-pluralrules";

import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import enCommon from "@/locales/en/common.json";

import { buildI18nOptions, DEFAULT_NAMESPACE, FALLBACK_LANGUAGE, resolveLanguage } from "./config";

// Every language the app ships. Launch is English only (D-009). Register a
// language here only once its files are complete.
export const resources = {
  en: { [DEFAULT_NAMESPACE]: enCommon },
} as const;

export const supportedLanguages = Object.keys(resources);

function deviceLanguage(): string {
  try {
    return resolveLanguage(
      getLocales().map((locale) => locale.languageTag),
      supportedLanguages,
    );
  } catch {
    // Never let locale detection stop the app from starting (it rings alarms).
    return FALLBACK_LANGUAGE;
  }
}

if (!i18n.isInitialized) {
  // The documented way to set up the shared instance.
  // eslint-disable-next-line import/no-named-as-default-member
  void i18n.use(initReactI18next).init(buildI18nOptions(resources, deviceLanguage()));
}

export default i18n;
