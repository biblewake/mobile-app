/**
 * Home's header over the woodland. Real data only: every number comes
 * from the server's Home state or the user's own alarms.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { StreakPill, Text, WeekDots, useTheme } from "@/components/ui";
import type { CompanionTimeOfDay } from "@/lib/contracts/companion";
import type { DayPart } from "@/lib/home/homeV3";

const GLASS = "rgba(255, 255, 255, 0.96)";

/** "Bible Wake", the greeting, the streak, the profile button (D-037) and this week's Scripture days. */
export function HomeHeader({
  timeOfDay,
  streak,
  week,
  weekActive,
  today,
  name,
  part,
  firstDay = false,
  onStreak,
  onProfile,
}: {
  timeOfDay: CompanionTimeOfDay;
  /** The server's streak; null hides the pill (never a made-up number). */
  streak: number | null;
  week: readonly string[];
  /** Null while unknown: the tracker isn't drawn rather than drawn empty. */
  weekActive: ReadonlySet<string> | null;
  today: string;
  /** The display name, or "" for a guest. */
  name: string;
  /** The greeting follows the clock, not the scene: 11 AM is still the morning. */
  part: DayPart;
  /** The first Scripture day: "Welcome" instead of the time of day. */
  firstDay?: boolean;
  onStreak: () => void;
  onProfile: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const ink = timeOfDay === "night" ? { color: "#FFFFFF" } : undefined;
  const greeting = firstDay ? t("homeV3.welcome") : t(`homeV3.greeting.${part}`);
  const initial = [...name][0]?.toLocaleUpperCase();
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
        <View style={{ flex: 1 }}>
          <Text variant="title.1" accessibilityRole="header" style={ink}>
            {t("home.v2.appTitle")}
          </Text>
          <Text variant="callout" style={ink} numberOfLines={1}>{name ? t("home.v2.greetingName", { greeting, name }) : greeting}</Text>
        </View>
        {streak !== null ? <StreakPill testID="home-streak" days={streak} onPress={onStreak} /> : null}
        <Pressable
          testID="home-profile"
          accessibilityRole="button"
          accessibilityLabel={t("home.v2.profile")}
          onPress={onProfile}
          hitSlop={6}
          style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.8 : 1 })}
        >
          {initial ? <Text variant="headline" color="text.link">{initial}</Text> : <Ionicons name="person" size={20} color={theme.colors["text.link"]} />}
        </Pressable>
      </View>
      {weekActive ? (
        <WeekDots markToday testID="home-week" dates={week} activeDates={weekActive} today={today} style={{ backgroundColor: GLASS }} />
      ) : null}
    </View>
  );
}
