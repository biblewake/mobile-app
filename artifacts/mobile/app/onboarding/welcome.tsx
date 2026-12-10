/** `onboarding.welcome` (DESIGN_DIRECTION §4.2 step 1): the Ark at first light. */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { ScenePlaceholder } from "@/features/home/ScenePlaceholder";
import { SignInSheet } from "@/features/onboarding/SignInSheet";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function WelcomeStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.welcome");
  const [signIn, setSignIn] = useState(false);
  return (
    <StepFrame
      step="onboarding.welcome"
      hideBack
      primary={{ label: t("onboarding.welcome.start"), onPress: next, testID: "onboarding-start" }}
      secondary={{ label: t("onboarding.welcome.haveAccount"), onPress: () => setSignIn(true), testID: "onboarding-have-account" }}
    >
      <ScenePlaceholder caption={t("home.sceneCaption")} />
      <View style={{ gap: theme.space[2], alignItems: "center", marginTop: theme.space[4] }}>
        <Text variant="title.1" align="center" accessibilityRole="header">
          {t("onboarding.welcome.title")}
        </Text>
        <Text variant="body" color="text.secondary" align="center">
          {t("onboarding.welcome.body")}
        </Text>
      </View>
      <SignInSheet visible={signIn} onClose={() => setSignIn(false)} />
    </StepFrame>
  );
}
