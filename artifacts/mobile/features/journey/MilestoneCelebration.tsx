import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, CelebrationLayout, Text, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import type { Discovery } from "@/lib/companion/profile";

export function MilestoneCelebration({ reward, resume, home }: { reward: Discovery; resume: () => void; home: () => void }) {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  if (!reward.reached) return null;
  return (
    <CelebrationLayout testID="journey-celebration" eyebrow={t("doveProfileV2.unlocked")}
      headline={t(reward.title as "journey.title")} body={t("doveProfileV2.found")}
      art={
        <View style={{ width: 266, maxWidth: "100%", height: 230, alignItems: "center", justifyContent: "center" }}>
          <View style={{ position: "absolute", backgroundColor: colors["fill.milestone"], opacity: 0.22, width: 210, height: 210, borderRadius: 105 }} />
          <Companion pose="flying" size={170} />
          <Ionicons name="star" size={20} color={colors["fill.milestone"]} style={{ position: "absolute", top: 18, right: 18 }} />
          <Ionicons name="star" size={16} color={colors["fill.milestone"]} style={{ position: "absolute", bottom: 23, left: 26 }} />
        </View>
      }
      actionLabel={t("doveProfileV2.resume")} onAction={resume}
      secondaryLabel={t("doveProfileV2.home")} onSecondary={home}>
      <Text align="center" variant="title.1">{t("doveProfileV2.days", { count: reward.days })}</Text>
      {reward.item ? (
        <Card tone="bg.success">
          <View style={{ flexDirection: "row", gap: space[4], alignItems: "center" }}>
            <Image source={ILLUSTRATIONS[reward.item]} contentFit="contain" style={{ width: 60, height: 60 }} />
            <View style={{ flex: 1 }}>
              <Text variant="eyebrow" color="text.success">{t("journey.discoveries")}</Text>
              <Text variant="headline">{t(`doveProfileV2.${reward.item}`)}</Text>
            </View>
          </View>
        </Card>
      ) : null}
    </CelebrationLayout>
  );
}
