/**
 * `onboarding.firstLesson` (§4.2 step 6): the first passage of the
 * foundational unit, with the same lesson body as `activity.lesson`. A
 * placeholder until A2's engine; it settles through the same functions then.
 */
import React from "react";
import { useTranslation } from "react-i18next";

import { currentBundle, orderedPassages } from "@/features/learn/content";
import { LessonBody } from "@/features/learn/LessonBody";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function FirstLessonStep() {
  const { t } = useTranslation();
  const next = useGoNext("onboarding.firstLesson");
  const bundle = currentBundle();
  const passage = orderedPassages(bundle)[0];
  return (
    <StepFrame
      step="onboarding.firstLesson"
      title={t("onboarding.firstLesson.title")}
      primary={{ label: t("onboarding.continue"), onPress: next, testID: "onboarding-continue" }}
    >
      <LessonBody bundle={bundle} passage={passage} />
    </StepFrame>
  );
}
