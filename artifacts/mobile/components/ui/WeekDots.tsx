import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { useTheme } from "./theme";

export interface WeekDotsProps {
  /** The week's dates, Monday first, as local `YYYY-MM-DD` (7 of them). */
  dates: readonly string[];
  /** Dates with Scripture activity, from the server (`user_daily_activity`). */
  activeDates: ReadonlySet<string>;
  /** Today's local date: marked, never assumed done. */
  today: string;
  /** home: green checks on a white card (Figma `29:22`); celebrate: larger gold dots (Figma `62:85`). */
  variant?: "home" | "celebrate";
  /** home only (V3): today is a blue dot until it counts, then its column turns green. */
  markToday?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * This week's Scripture-active days, Monday to Sunday. A day is done only if
 * the server says so; today is highlighted but not filled until it is.
 */
export function WeekDots({ dates, activeDates, today, variant = "home", markToday = false, testID, style }: WeekDotsProps) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const days = useMemo(() => {
    const short = new Intl.DateTimeFormat(i18n.language, { weekday: "narrow" });
    const long = new Intl.DateTimeFormat(i18n.language, { weekday: "long" });
    return dates.map((d) => {
      const date = new Date(`${d}T12:00:00`);
      return { date: d, short: short.format(date), long: long.format(date) };
    });
  }, [dates, i18n.language]);
  const celebrate = variant === "celebrate";
  const dot = celebrate ? 29 : 18;

  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: "row",
          justifyContent: "space-between",
          backgroundColor: theme.colors["bg.surface"],
          borderRadius: celebrate ? 19 : theme.radius.lg,
          borderWidth: celebrate ? 2 : 0,
          borderColor: theme.colors["bg.streak"],
          padding: celebrate ? theme.space[3] : theme.space[1],
        },
        style,
      ]}
    >
      {days.map((day) => {
        const done = activeDates.has(day.date);
        const isToday = day.date === today;
        const fill = celebrate
          ? done
            ? isToday
              ? theme.colors["text.celebrate"]
              : theme.colors["fill.milestonePast"]
            : theme.colors["bg.sunken"]
          : done
            ? theme.colors["fill.success"]
            : markToday && isToday
              ? theme.colors["fill.brandBright"]
              : theme.colors["fill.track"];
        return (
          <View
            key={day.date}
            accessible
            accessibilityLabel={t(done ? "ui.week.done" : "ui.week.notDone", { day: day.long })}
            style={{
              flex: 1,
              alignItems: "center",
              gap: theme.space[1],
              paddingVertical: theme.space[1],
              borderRadius: 11,
              backgroundColor: !celebrate && isToday ? theme.colors[markToday && done ? "bg.success" : "bg.info"] : "transparent",
            }}
          >
            <Text variant="caption" color={isToday ? (celebrate ? "text.accent" : "text.link") : "text.secondary"}>
              {day.short}
            </Text>
            <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: fill, alignItems: "center", justifyContent: "center" }}>
              {done ? <Ionicons name="checkmark" size={celebrate ? 17 : 12} color={theme.colors["text.onBrand"]} /> : markToday && isToday && !celebrate ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: theme.colors["bg.surface"] }} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
