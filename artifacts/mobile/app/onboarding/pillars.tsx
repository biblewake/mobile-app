/** `onboarding.pillars` (§4.2 step 2): what the user wants help with. At least one. */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { useTheme } from "@/components/ui";
import { ChoiceRow } from "@/features/onboarding/ChoiceRow";
import { PILLARS, updateOnboardingDraft, useOnboardingDraft, type Pillar } from "@/features/onboarding/draft";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

const ICONS: Record<Pillar, "alarm" | "book" | "chatbubble-ellipses"> = {
  wake: "alarm",
  memorize: "book",
  confess: "chatbubble-ellipses",
};

export default function PillarsStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.pillars");
  const { pillars } = useOnboardingDraft();
  const toggle = (p: Pillar) =>
    updateOnboardingDraft({ pillars: pillars.includes(p) ? pillars.filter((x) => x !== p) : PILLARS.filter((x) => x === p || pillars.includes(x)) });

  return (
    <StepFrame
      step="onboarding.pillars"
      title={t("onboarding.pillars.title")}
      subtitle={t("onboarding.pillars.subtitle")}
      primary={{ label: t("onboarding.continue"), onPress: next, disabled: pillars.length === 0, testID: "onboarding-continue" }}
    >
      <View style={{ gap: theme.space[3], marginTop: theme.space[2] }}>
        {PILLARS.map((p) => (
          <ChoiceRow
            key={p}
            testID={`pillar-${p}`}
            icon={ICONS[p]}
            title={t(`onboarding.pillars.${p}.title`)}
            body={t(`onboarding.pillars.${p}.body`)}
            selected={pillars.includes(p)}
            onPress={() => toggle(p)}
          />
        ))}
      </View>
    </StepFrame>
  );
}
