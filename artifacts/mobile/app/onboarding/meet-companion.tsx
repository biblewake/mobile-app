/**
 * `onboarding.meetCompanion` (§4.2 step 3): the dove hops up onto the rail.
 * The scene is A4's `<MeetCompanionStep onDone />` (BW-G2-06); A5 adds the
 * caption and the button, which turns on at arrivalDone (or after 4 s).
 */
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui";
import { MeetCompanionStep as MeetCompanionScene } from "@/features/companion";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function MeetCompanionStep() {
  const { t } = useTranslation();
  const next = useGoNext("onboarding.meetCompanion");
  const [arrived, setArrived] = useState(false);
  const onArrived = useCallback(() => setArrived(true), []);
  return (
    <StepFrame
      step="onboarding.meetCompanion"
      title={t("onboarding.meetCompanion.title")}
      primary={{ label: t("onboarding.meetCompanion.continue"), onPress: next, disabled: !arrived, testID: "onboarding-continue" }}
    >
      <MeetCompanionScene testID="meet-companion-scene" onDone={onArrived} />
      <Text variant="body" color="text.secondary" align="center" accessibilityLiveRegion="polite">
        {t("onboarding.meetCompanion.caption")}
      </Text>
    </StepFrame>
  );
}
