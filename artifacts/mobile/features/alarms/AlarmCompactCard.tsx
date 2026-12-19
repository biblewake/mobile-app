/**
 * The compact alarm card (Figma 103:3, 103:16, 103:30 "Alarms V2 / Compact"): the time, the
 * name and repeat days, a switch, and a lower row with the verse (or "Normal alarm") and its
 * mode and checks. An alarm that is on but not confirmed by the native schedule says so.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Text, Toggle, useTheme } from "@/components/ui";
import type { AlarmConfirmation, HomeAlarm } from "@/lib/alarm/alarmsHome";

import { alarmClock, alarmClockText, alarmDetail, alarmName, alarmSubtitle } from "./format";

export interface AlarmCompactCardProps {
  alarm: HomeAlarm;
  status: AlarmConfirmation;
  onToggle: () => void;
  onPress: () => void;
  /** While a switch change is being scheduled. */
  busy?: boolean;
}

export function AlarmCompactCard({ alarm, status, onToggle, onPress, busy }: AlarmCompactCardProps) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { time, meridiem } = alarmClock(alarm);
  const detail = alarmDetail(alarm, t);
  const off = !alarm.enabled;
  const ink = off ? "text.secondary" : "text.primary";
  const name = alarmName(alarm, t);
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={t("alarmsHome.card.edit", { time: alarmClockText(alarm), name })}
      testID={`alarm-card-${alarm.id}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.colors["bg.surface"],
          borderColor: theme.colors["border.subtle"],
          borderRadius: theme.radius.xl,
          padding: theme.space[3],
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      <View style={styles.top}>
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <View style={styles.clock}>
            <Text variant="display.time" color={ink} style={styles.time}>
              {time}
            </Text>
            <Text variant="title.3" color={ink}>
              {meridiem}
            </Text>
          </View>
          <Text variant="callout" color="text.secondary" numberOfLines={1}>
            {alarmSubtitle(alarm, t, i18n.language)}
          </Text>
          {(status === "notConfirmed" || status === "unknown") && (
            <View style={styles.flag} testID={`alarm-card-unconfirmed-${alarm.id}`}>
              <Ionicons name="alert-circle" size={16} color={theme.colors["text.retry"]} />
              <Text variant="footnote" color="text.retry">
                {t("alarmsHome.sections.notConfirmed")}
              </Text>
            </View>
          )}
        </View>
        <Toggle
          value={alarm.enabled}
          onValueChange={onToggle}
          disabled={busy}
          accessibilityLabel={t("alarmsHome.card.toggle", { time: alarmClockText(alarm), name })}
          testID={`alarm-toggle-${alarm.id}`}
        />
      </View>
      <View style={[styles.lower, { borderTopColor: theme.colors["border.subtle"], paddingTop: theme.space[2], marginTop: theme.space[2] }]}>
        <Ionicons
          name={detail.scripture ? "book-outline" : "alarm-outline"}
          size={22}
          color={detail.scripture ? theme.colors[ink] : theme.colors["fill.brandBright"]}
        />
        <Text variant="headline" color={ink} numberOfLines={1} style={{ flexShrink: 1 }}>
          {detail.label}
        </Text>
        <View style={{ flex: 1 }} />
        <Text variant="footnote" color="text.secondary" numberOfLines={2} style={{ flexShrink: 1 }}>
          {detail.detail}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={theme.colors["fill.toggleOn"]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  clock: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  time: { fontSize: 30, lineHeight: 36 },
  flag: { flexDirection: "row", alignItems: "center", gap: 4 },
  lower: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1 },
});
