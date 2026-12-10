/**
 * Today's Scripture goals on Home (DESIGN_DIRECTION §4.1): one compact row,
 * a ring per chosen pillar that fills when the server says it's done today
 * (`HomeState.today`, settlement 1.7.0). Renders nothing until the server
 * state has loaded (never a guessed ring); see lib/home/goals.ts.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, ProgressRing, Text, useTheme } from "@/components/ui";
import { goalRings, type GoalPillar, type TodayPillars } from "@/lib/home/goals";

import { useChosenPillars } from "./pillars";

const ICON: Record<GoalPillar, React.ComponentProps<typeof Ionicons>["name"]> = {
  wake: "sunny",
  memorize: "book",
  confess: "chatbubble-ellipses",
};

export function GoalRings({ today }: { today: TodayPillars | null | undefined }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const chosen = useChosenPillars();
  const rings = goalRings(today, chosen);
  if (!rings) return null;

  return (
    <Card testID="home-goals">
      <View style={{ gap: theme.space[3] }}>
        <Text variant="footnote" color="text.secondary" accessibilityRole="header">
          {t("home.goals.title")}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
          {rings.map(({ pillar, done }) => {
            const label = t(`home.goals.pillar.${pillar}`);
            return (
              <View
                key={pillar}
                testID={`home-goal-${pillar}`}
                accessible
                accessibilityLabel={t(done ? "home.goals.a11y.done" : "home.goals.a11y.notYet", { pillar: label })}
                style={{ alignItems: "center", gap: theme.space[1] }}
              >
                <ProgressRing progress={done ? 1 : 0}>
                  <Ionicons
                    name={done ? "checkmark" : ICON[pillar]}
                    size={22}
                    color={done ? theme.colors["text.success"] : theme.colors["text.secondary"]}
                  />
                </ProgressRing>
                <Text variant="caption" color={done ? "text.primary" : "text.secondary"}>
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </Card>
  );
}
