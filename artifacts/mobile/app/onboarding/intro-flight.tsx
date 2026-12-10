/**
 * `onboarding.introFlight` (§4.2 step 9): the dove's first, short flight and
 * the first keepsake. The step is A4's `<IntroFlightStep onDone />`
 * (BW-G2-06), which owns its beats and buttons; until it lands, a
 * placeholder with the same props. Returning users finish onboarding here
 * (navigation contract §3.2: meet, name, intro flight, then Home).
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Text, useTheme } from "@/components/ui";
import { IntroFlightPlaceholder } from "@/features/onboarding/IntroFlightPlaceholder";
import { useOnboardingDraft } from "@/features/onboarding/draft";
import { useFinishOnboarding } from "@/features/onboarding/finish";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";
import { useDoveName } from "@/features/onboarding/useDoveName";

export default function IntroFlightStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.introFlight");
  const { returning } = useOnboardingDraft();
  const { finish, status } = useFinishOnboarding();
  const name = useDoveName();
  const busy = status === "running" || status === "signingIn";

  return (
    <StepFrame step="onboarding.introFlight" title={t("onboarding.introFlight.title", { name })} subtitle={t("onboarding.introFlight.body", { name })}>
      <IntroFlightPlaceholder
        name={name}
        doneLabel={returning ? t("onboarding.introFlight.toHome") : t("onboarding.continue")}
        onDone={returning ? () => void finish() : next}
      />
      {returning && (busy || status === "failed") ? (
        <View style={{ gap: theme.space[2], alignItems: "center" }}>
          <Text variant="footnote" color="text.secondary" align="center">
            {status === "failed" ? t("onboarding.notifications.failedBody") : t("onboarding.notifications.finishing")}
          </Text>
          {status === "failed" ? <Button variant="ghost" label={t("onboarding.retry")} onPress={() => void finish()} /> : null}
        </View>
      ) : null}
    </StepFrame>
  );
}
