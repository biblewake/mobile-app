/**
 * `onboarding.firstConfession` (§4.2 step 7): one confession, the quiet screen (§4.5). Confirming
 * settles it like any confession (BW-G2-08), queued until there's a session. This step doesn't ask
 * how it was confessed, so it records `read`: the user read it on screen at the least.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";

import { ConfessionBody } from "@/features/learn/ConfessionBody";
import { beginConfession, settleConfession } from "@/features/learn/confession/settleConfession";
import { currentBundle, orderedPassages } from "@/features/learn/content";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function FirstConfessionStep() {
  const { t, i18n } = useTranslation();
  const next = useGoNext("onboarding.firstConfession");
  const bundle = currentBundle();
  const passage = orderedPassages(bundle)[0];
  const [start] = useState(beginConfession);
  const [settled, setSettled] = useState(false);
  const confess = () => {
    if (!settled) {
      setSettled(true);
      void settleConfession({ start, bundle, passage, language: i18n.language, mode: "read" }).catch(() => {});
    }
    next();
  };
  return (
    <StepFrame
      step="onboarding.firstConfession"
      title={t("onboarding.firstConfession.title")}
      subtitle={t("onboarding.firstConfession.subtitle")}
      primary={{ label: t("onboarding.firstConfession.declare"), onPress: confess, testID: "onboarding-continue" }}
    >
      <ConfessionBody bundle={bundle} passage={passage} />
    </StepFrame>
  );
}
