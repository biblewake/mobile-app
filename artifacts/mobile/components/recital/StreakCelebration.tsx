import React from "react";
import { useTranslation } from "react-i18next";
import { CelebrationLayout } from "@/components/ui";

export default function StreakCelebration({ streak, onContinue }: { streak: number; onContinue: () => void }) {
  const { t } = useTranslation();
  return (
    <CelebrationLayout
      testID="wake-streak"
      numeral={String(streak)}
      eyebrow={t("wakeFlow.streak")}
      headline={t("wakeFlow.days", { count: streak })}
      actionLabel={t("actions.continue")}
      onAction={onContinue}
    />
  );
}
