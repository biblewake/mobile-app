/** The pieces the Memorize screens share (Figma Memorize A01 to A08). Strings come in translated. */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";

import { Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor, type ArtKey } from "@/lib/art/artRegistry";

/** Two columns stop fitting: small phones and large text stack instead. */
export function useCompact(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width < 350 || fontScale > 1.2;
}

export function BackLink({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable testID="memorize-back" accessibilityRole="button" accessibilityLabel={t("memorize.back")} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 44, paddingRight: 16, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name="chevron-back" size={16} color={theme.colors["text.link"]} />
      <Text variant="callout" color="text.link">{t("memorize.back")}</Text>
    </Pressable>
  );
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="title.1" accessibilityRole="header">{title}</Text>
      {subtitle ? <Text color="text.secondary">{subtitle}</Text> : null}
    </View>
  );
}

/** Mastered, retained and due today. Only drawn once the server's history is known. */
export function CountTiles({ mastered, retained, due }: { mastered: number; retained: number; due: number }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const tiles = [
    { key: "mastered", value: mastered, bg: "bg.success" },
    { key: "retained", value: retained, bg: "bg.info" },
    { key: "due", value: due, bg: due > 0 ? "bg.streak" : "bg.sunken" },
  ] as const;
  const stack = fontScale > 1.4;
  return (
    <View style={{ flexDirection: stack ? "column" : "row", gap: theme.space[2] }}>
      {tiles.map(({ key, value, bg }) => {
        const label = t(`memorize.count.${key}`);
        return (
          <View key={key} testID={`memorize-count-${key}`} accessible accessibilityLabel={t("memorize.count.a11y", { label, value })}
            style={{ flexGrow: 1, flexBasis: stack ? "auto" : 0, minHeight: 66, paddingVertical: theme.space[2], paddingHorizontal: theme.space[1], alignItems: "center", justifyContent: "center", borderRadius: theme.radius.lg, backgroundColor: theme.colors[bg] }}>
            <Text variant="title.2">{String(value)}</Text>
            <Text variant="caption" color="text.secondary" align="center">{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export interface RowCardProps {
  title: string;
  subtitle?: string;
  /** The word in the pill at the end ("Open"), or a check for a mastered passage. */
  action?: string;
  check?: boolean;
  emphasis?: boolean;
  /** The pill in the review colour: this passage is due. */
  due?: boolean;
  onPress: () => void;
  testID?: string;
}

/** A white row with what it opens in a pill at the end. The whole row is the button. */
export function RowCard({ title, subtitle, action, check, emphasis, due, onPress, testID }: RowCardProps) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={[title, subtitle, action].filter(Boolean).join(", ")} onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: theme.space[3], minHeight: 64, paddingVertical: theme.space[3], paddingLeft: theme.space[3], paddingRight: theme.space[3],
        borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors["border.subtle"], backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.8 : 1,
      })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{title}</Text>
        {subtitle ? <Text variant="footnote" color="text.secondary">{subtitle}</Text> : null}
      </View>
      {check || action ? (
        <View style={{ minWidth: 72, maxWidth: "40%", minHeight: 26, paddingHorizontal: theme.space[2], alignItems: "center", justifyContent: "center", borderRadius: theme.radius.sm,
          backgroundColor: theme.colors[check ? "bg.success" : due ? "bg.streak" : emphasis ? "bg.info" : "bg.sunken"] }}>
          {check ? <Ionicons name="checkmark" size={16} color={theme.colors["text.success"]} /> : <Text variant="label" color="text.link">{action}</Text>}
        </View>
      ) : null}
    </Pressable>
  );
}

/** A strip of artwork, cropped at `focus` (0 top, 1 bottom). Decoration only. */
export function ArtStrip({ name, height, focus }: { name: ArtKey; height: number; focus: number }) {
  const theme = useTheme();
  return (
    <Image source={ILLUSTRATIONS[stillFor(name)]} contentFit="cover" contentPosition={{ top: `${Math.round(focus * 100)}%`, left: "50%" }}
      style={{ height, borderRadius: theme.radius.lg, backgroundColor: theme.colors["bg.info"] }}
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
  );
}

/** One quiet line about the data itself: signed out, stale, syncing. Tappable when there's a retry. */
export function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const style = { minHeight: 44, justifyContent: "center", paddingHorizontal: theme.space[3], paddingVertical: theme.space[2], borderRadius: theme.radius.md, backgroundColor: theme.colors["bg.info"], gap: 2 } as const;
  if (!onRetry) return <View style={style}><Text variant="footnote">{text}</Text></View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${text} ${t("memorize.retry")}`} onPress={onRetry} style={style}>
      <Text variant="footnote">{text}</Text>
      <Text variant="label" color="text.link">{t("memorize.retry")}</Text>
    </Pressable>
  );
}
