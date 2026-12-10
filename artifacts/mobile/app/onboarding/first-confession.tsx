/** `onboarding.firstConfession` (§4.2 step 7): one confession, the quiet screen (§4.5). */
import React from "react";
import { useTranslation } from "react-i18next";

import { ConfessionBody } from "@/features/learn/ConfessionBody";
import { currentBundle, orderedPassages } from "@/features/learn/content";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function FirstConfessionStep() {
  const { t } = useTranslation();
  const next = useGoNext("onboarding.firstConfession");
  const bundle = currentBundle();
  const passage = orderedPassages(bundle)[0];
  return (
    <StepFrame
      step="onboarding.firstConfession"
      title={t("onboarding.firstConfession.title")}
      subtitle={t("onboarding.firstConfession.subtitle")}
      primary={{ label: t("onboarding.firstConfession.declare"), onPress: next, testID: "onboarding-continue" }}
    >
      <ConfessionBody bundle={bundle} passage={passage} />
    </StepFrame>
  );
}
