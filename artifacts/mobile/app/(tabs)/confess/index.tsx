/**
 * Confess (`tabs.confess`, D-029): its own tab root. Until G3.5 Phase 2 (Confess Home V2) it is a
 * simple list of the current pathway's confessions, each opening the confession flow
 * (`activity.confession`, A2's #75).
 *
 * A confession is a first-person paraphrase, never Bible text: each row is labelled
 * "Paraphrase of <ref>" (content schema; plan rule 3). Nothing here is scored or recorded.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, EmptyState, Screen, Text, useTheme } from "@/components/ui";
import { localized, orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";

export default function ConfessScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const bundle = useCurrentBundle();
  const refOf = usePassageRef();
  const passages = useMemo(() => orderedPassages(bundle).filter((p) => p.confession), [bundle]);

  return (
    <Screen inTabs title={t("confessTab.title")} testID="confess-screen">
      <Text variant="body" color="text.secondary">
        {t("confessTab.subtitle")}
      </Text>
      {passages.length === 0 ? (
        <EmptyState icon="mic-outline" title={t("confessTab.empty.title")} body={t("confessTab.empty.body")} />
      ) : (
        <View style={{ gap: theme.layout.cardGap }}>
          {passages.map((passage) => {
            const ref = refOf(passage.ref);
            const text = localized(passage.confession!.text, i18n.language);
            return (
              <Card
                key={passage.slug}
                testID={`confess-row-${passage.slug}`}
                accessibilityLabel={`${t("confessTab.paraphrase", { ref })}. ${text}`}
                onPress={() => router.push(hrefForScreen("activity.confession", { confession: passage.slug }) as Href)}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: theme.radius.md,
                      backgroundColor: theme.colors["bg.success"],
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="mic-outline" size={20} color={theme.colors["text.success"]} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="headline" numberOfLines={2}>
                      {text}
                    </Text>
                    <Text variant="footnote" color="text.secondary">
                      {t("confessTab.paraphrase", { ref })}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={theme.colors["text.secondary"]} />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
