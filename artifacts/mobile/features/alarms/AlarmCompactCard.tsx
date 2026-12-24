/**
 * A saved alarm (V3 A01): the time, its name and days, and its verse and mode. The switch is what
 * the user chose; an alarm that is on but missing from the phone's schedule says so in words.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Text, Toggle, useTheme } from "@/components/ui";
import type { AlarmConfirmation, HomeAlarm } from "@/lib/alarm/alarmsHome";

import { alarmClockText, alarmDetail, alarmName, alarmSubtitle } from "./format";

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
  const detail = alarmDetail(alarm, t);
  const off = !alarm.enabled;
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
          borderRadius: theme.radius.lg,
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[3],
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <Text variant="display.time" color={off ? "text.secondary" : "text.primary"} style={styles.time}>
          {alarmClockText(alarm)}
        </Text>
        <Text variant="callout" color="text.secondary">
          {alarmSubtitle(alarm, t, i18n.language)}
        </Text>
        {status === "notConfirmed" || status === "unknown" || status === "undeleted" ? (
          <View style={styles.flag} testID={`alarm-card-unconfirmed-${alarm.id}`}>
            <Ionicons name="alert-circle" size={16} color={theme.colors["text.retry"]} />
            <Text variant="footnote" color="text.retry" style={{ flexShrink: 1 }}>
              {t(status === "undeleted" ? "alarmsHome.card.undeleted" : status === "unknown" ? "alarmsHome.card.unknown" : "alarmsHome.card.notScheduled")}
            </Text>
          </View>
        ) : (
          <Text variant="footnote" color="text.secondary">
            {detail.scripture ? `${detail.label} \u00b7 ${detail.detail}` : detail.label}
          </Text>
        )}
      </View>
      <Toggle
        value={alarm.enabled}
        onValueChange={onToggle}
        disabled={busy}
        accessibilityLabel={t("alarmsHome.card.toggle", { time: alarmClockText(alarm), name })}
        testID={`alarm-toggle-${alarm.id}`}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "flex-start", gap: 12, borderWidth: 1 },
  time: { fontSize: 32, lineHeight: 38 },
  flag: { flexDirection: "row", alignItems: "center", gap: 4 },
});
