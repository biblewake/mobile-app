import { useTranslation } from "react-i18next";

import { useOnboardingDraft } from "./draft";

/** The name the user gave the dove, or "your dove" before it has one. */
export function useDoveName(): string {
  const { t } = useTranslation();
  const { companionName } = useOnboardingDraft();
  return companionName ?? t("onboarding.yourDove");
}
