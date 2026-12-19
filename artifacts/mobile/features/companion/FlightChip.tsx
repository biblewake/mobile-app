/**
 * The flight chip at the bottom-left of the Home scene (design direction v2
 * §4.7): one state at a time, always visible, so Home always says where the
 * dove is. The return time is a clock time, never a countdown.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Button, ProgressBar, Sheet, Text, useTheme } from "@/components/ui";
import { hrefForScreen } from "@/features/shell/deepLinks";

import { useFlight } from "./hooks";

export function FlightChip({ name }: { name: string }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const flight = useFlight();
  const [sheet, setSheet] = useState<"readiness" | "inFlight" | null>(null);
  const { chip } = flight;
  if (!chip) return null;

  const surface = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: theme.space[2],
    backgroundColor: theme.colors["bg.surface"],
    borderRadius: theme.radius.pill,
    borderWidth: 2,
    borderColor: theme.colors["border.subtle"],
    paddingHorizontal: theme.space[3],
    paddingVertical: theme.space[2],
    alignSelf: "flex-start" as const,
  };

  let body: React.ReactNode;
  if (chip.kind === "ready") {
    body = (
      <Button
        label={t("companion.chip.ready", { name })}
        icon="paper-plane"
        size="md"
        loading={flight.isPending}
        onPress={() => void flight.start()}
        testID="flight-chip-start"
      />
    );
  } else if (chip.kind === "building" || chip.kind === "flownToday") {
    const label = chip.kind === "building" ? t("companion.chip.building") : t("companion.chip.flownToday");
    body = (
      <Pressable
        onPress={() => setSheet("readiness")}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${t("companion.chip.readinessValue", { energy: chip.energy, cap: chip.energyCap })}`}
        style={surface}
        testID="flight-chip"
      >
        <Ionicons name="sunny-outline" size={18} color={theme.colors["fill.milestone"]} />
        <View style={{ gap: theme.space[1] }}>
          <Text variant="footnote">{label}</Text>
          <ProgressBar progress={chip.energy / chip.energyCap} segments={3} height={8} style={{ width: 120 }} />
        </View>
        <Text variant="caption" color="text.secondary">
          {t("companion.chip.readinessValue", { energy: chip.energy, cap: chip.energyCap })}
        </Text>
      </Pressable>
    );
  } else if (chip.kind === "inFlight") {
    const time = new Intl.DateTimeFormat(i18n.language, { hour: "numeric", minute: "2-digit" }).format(
      new Date(chip.returnsAtUtc),
    );
    body = (
      <Pressable onPress={() => setSheet("inFlight")} accessibilityRole="button" style={surface} testID="flight-chip">
        <Ionicons name="paper-plane-outline" size={18} color={theme.colors["text.link"]} />
        <Text variant="footnote">{t("companion.chip.inFlight", { time })}</Text>
      </Pressable>
    );
  } else {
    body = (
      <Pressable
        onPress={() => router.push(hrefForScreen("adventure.return", {}) as Href)}
        accessibilityRole="button"
        style={[surface, { borderColor: theme.colors["fill.milestone"] }]}
        testID="flight-chip"
      >
        <Ionicons name="gift-outline" size={18} color={theme.colors["fill.milestone"]} />
        <Text variant="footnote">{t("companion.chip.back")}</Text>
      </Pressable>
    );
  }

  return (
    <>
      {body}
      <Sheet
        visible={sheet === "readiness"}
        onClose={() => setSheet(null)}
        title={t("companion.sheet.readiness.title")}
        closeLabel={t("companion.sheet.close")}
      >
        <View style={{ gap: theme.space[3] }}>
          <Text variant="body">{t("companion.sheet.readiness.body", { name })}</Text>
          {chip.kind === "building" || chip.kind === "flownToday" ? (
            <ProgressBar
              progress={chip.energy / chip.energyCap}
              segments={3}
              accessibilityLabel={t("companion.chip.readinessValue", { energy: chip.energy, cap: chip.energyCap })}
            />
          ) : null}
          {chip.kind === "flownToday" ? (
            <Text variant="callout" color="text.secondary">
              {t("companion.sheet.readiness.flownToday", { name })}
            </Text>
          ) : null}
        </View>
      </Sheet>
      <Sheet
        visible={sheet === "inFlight"}
        onClose={() => setSheet(null)}
        title={t("companion.sheet.inFlight.title", { name })}
        closeLabel={t("companion.sheet.close")}
      >
        <Text variant="body">
          {chip.kind === "inFlight"
            ? t("companion.sheet.inFlight.body", {
                name,
                time: new Intl.DateTimeFormat(i18n.language, { hour: "numeric", minute: "2-digit" }).format(
                  new Date(chip.returnsAtUtc),
                ),
              })
            : ""}
        </Text>
      </Sheet>
    </>
  );
}
