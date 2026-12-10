/** `onboarding.yourName` (§4.2 step 5): optional, with Skip. Asked by the app, not the dove. */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { TextField, useTheme } from "@/components/ui";
import { updateOnboardingDraft, useOnboardingDraft } from "@/features/onboarding/draft";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

const MAX_NAME = 40;

export default function YourNameStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.yourName");
  const draft = useOnboardingDraft();
  const [value, setValue] = useState(draft.userName ?? "");

  const save = () => {
    const name = value.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
    updateOnboardingDraft({ userName: name || null });
    next();
  };
  const skip = () => {
    updateOnboardingDraft({ userName: null });
    next({ skipped: true });
  };

  return (
    <StepFrame
      step="onboarding.yourName"
      title={t("onboarding.yourName.title")}
      subtitle={t("onboarding.yourName.subtitle")}
      primary={{ label: t("onboarding.continue"), onPress: save, disabled: value.trim() === "", testID: "onboarding-continue" }}
      secondary={{ label: t("onboarding.skip"), onPress: skip, testID: "onboarding-skip" }}
    >
      <View style={{ marginTop: theme.space[2] }}>
        <TextField
          testID="user-name-input"
          label={t("onboarding.yourName.label")}
          placeholder={t("onboarding.yourName.placeholder")}
          value={value}
          onChangeText={setValue}
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
          maxLength={MAX_NAME}
          returnKeyType="done"
          onSubmitEditing={save}
        />
      </View>
    </StepFrame>
  );
}
