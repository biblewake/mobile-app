/**
 * `onboarding.meetCompanion` (§4.2 step 3): the dove hops up onto the rail.
 * The scene is A4's `<MeetCompanionStep onDone />` (BW-G2-06); until it
 * lands, a placeholder with the same props. The button turns on when the
 * arrival is done.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";

import { MeetCompanionPlaceholder } from "@/features/onboarding/MeetCompanionPlaceholder";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function MeetCompanionStep() {
  const { t } = useTranslation();
  const next = useGoNext("onboarding.meetCompanion");
  const [arrived, setArrived] = useState(false);
  return (
    <StepFrame
      step="onboarding.meetCompanion"
      title={t("onboarding.meetCompanion.title")}
      primary={{ label: t("onboarding.meetCompanion.continue"), onPress: next, disabled: !arrived, testID: "onboarding-continue" }}
    >
      <MeetCompanionPlaceholder caption={t("onboarding.meetCompanion.caption")} onDone={() => setArrived(true)} />
    </StepFrame>
  );
}
