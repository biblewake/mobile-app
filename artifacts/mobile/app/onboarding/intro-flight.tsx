/**
 * `onboarding.introFlight` (§4.2 step 9): the dove's first, short flight and
 * the first keepsake. A4's `<IntroFlightStep onDone />` (BW-G2-06) is the
 * whole screen, with its own beats and buttons, so there is no StepFrame or
 * footer here. Its start and claim settle in the background, offline
 * included. Returning users finish onboarding here (navigation contract
 * §3.2: meet, name, intro flight, then Home).
 */
import React, { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui";
import { IntroFlightStep as IntroFlightScene, useCompanionName } from "@/features/companion";
import { trackStepCompleted } from "@/features/onboarding/analytics";
import { useOnboardingDraft } from "@/features/onboarding/draft";
import { useFinishOnboarding } from "@/features/onboarding/finish";
import { StepFrame, useGoNext, useRememberStep } from "@/features/onboarding/StepFrame";

export default function IntroFlightStep() {
  const { t } = useTranslation();
  const next = useGoNext("onboarding.introFlight");
  const { returning, companionName: draftName } = useOnboardingDraft();
  const companionName = useCompanionName() ?? draftName;
  const { finish, status } = useFinishOnboarding();
  useRememberStep("onboarding.introFlight");

  // The scene calls onDone from an effect, so it must stay stable; the ref
  // always holds this render's finish and next (never a stale closure).
  const latest = useRef(() => {});
  useEffect(() => {
    latest.current = returning
      ? () => {
          trackStepCompleted("onboarding.introFlight");
          void finish();
        }
      : () => next();
  });
  const onDone = useCallback(() => latest.current(), []);

  if (returning && status !== "idle") {
    const failed = status === "failed";
    return (
      <StepFrame
        step="onboarding.introFlight"
        title={failed ? t("onboarding.notifications.failedTitle") : undefined}
        primary={failed ? { label: t("onboarding.retry"), onPress: () => void finish(), testID: "onboarding-retry" } : undefined}
      >
        <Text variant="body" color="text.secondary" align="center" accessibilityLiveRegion="polite">
          {failed ? t("onboarding.notifications.failedBody") : t("onboarding.notifications.finishing")}
        </Text>
      </StepFrame>
    );
  }

  return <IntroFlightScene testID="onboarding-onboarding.introFlight" name={companionName} onDone={onDone} />;
}
