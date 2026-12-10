/**
 * `onboarding.nameCompanion` (§4.2 step 4): name the dove. Any script, emoji,
 * up to the contract's length, with Shuffle for localized suggestions
 * (Finch's naming step, Mobbin). The name is checked with the contract's
 * rules; the server saves it at the finish (`set_companion_name`).
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Chip, TextField, useTheme } from "@/components/ui";
import { setCompanionNameCache, useCompanionEvents } from "@/features/companion";
import { COMPANION_NAME_ERROR_KEYS } from "@/lib/contracts/companion";
import { checkCompanionName } from "@/lib/onboarding/companionName";
import { updateOnboardingDraft, useOnboardingDraft } from "@/features/onboarding/draft";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function NameCompanionStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.nameCompanion");
  const draft = useOnboardingDraft();
  const { send } = useCompanionEvents();
  const [value, setValue] = useState(draft.companionName ?? "");
  const [showError, setShowError] = useState(false);
  const check = checkCompanionName(value);
  const suggestions = t("onboarding.nameCompanion.suggestions", { returnObjects: true }) as unknown as string[];

  const shuffle = () => {
    const pool = suggestions.filter((s) => s !== value.trim());
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? suggestions[0];
    setValue(pick);
    setShowError(false);
  };

  const submit = () => {
    if (!check.ok) {
      setShowError(true);
      return;
    }
    updateOnboardingDraft({ companionName: check.name, companionNameChosenAtUtc: new Date().toISOString() });
    // Every screen shows the new name at once (the server copy is saved at the finish).
    setCompanionNameCache(check.name);
    // The dove reacts to its name on the next screen's scene; never wait on it here.
    send("companion_name_saved", undefined);
    next();
  };

  return (
    <StepFrame
      step="onboarding.nameCompanion"
      title={t("onboarding.nameCompanion.title")}
      primary={{ label: t("onboarding.continue"), onPress: submit, disabled: value.trim() === "", testID: "onboarding-continue" }}
    >
      <View style={{ gap: theme.space[3], marginTop: theme.space[2] }}>
        <TextField
          testID="companion-name-input"
          label={t("onboarding.nameCompanion.label")}
          placeholder={t("onboarding.nameCompanion.placeholder")}
          value={value}
          onChangeText={(text) => {
            setValue(text);
            setShowError(false);
          }}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={submit}
          error={showError && !check.ok ? t(COMPANION_NAME_ERROR_KEYS[check.error] as "companion.name.error.empty") : null}
          hint={t("onboarding.nameCompanion.changeLater")}
        />
        <Chip testID="companion-name-shuffle" icon="shuffle" label={t("onboarding.nameCompanion.shuffle")} onPress={shuffle} />
      </View>
    </StepFrame>
  );
}
