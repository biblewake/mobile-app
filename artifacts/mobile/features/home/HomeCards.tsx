/**
 * Home's cards (V3, H01 to H08). Presentation only: which card leads and what a row says come from
 * lib/home/homeV3.ts and the server's Home state.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import type { GoalPillar } from "@/lib/home/goals";
import { ROW_TILE, TILE, type CardColors } from "@/lib/home/homePalette";

export const PILLAR_ICON: Record<GoalPillar, React.ComponentProps<typeof Ionicons>["name"]> = {
  wake: "alarm-outline",
  memorize: "book-outline",
  confess: "mic-outline",
};

function Tile({ pillar, bg, color, size }: { pillar: GoalPillar; bg: string; color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: bg }}>
      <Ionicons name={PILLAR_ICON[pillar]} size={size * 0.55} color={color} />
    </View>
  );
}

/** The one primary action: gold for Wake, blue for Memorize, purple for Confess. */
export function PrimaryCard({ pillar, colors, title, body, action, onPress }: {
  pillar: GoalPillar;
  colors: CardColors;
  title: string;
  body: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <View testID="home-primary" style={{ borderRadius: 18, padding: 13, gap: 12, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 13 }}>
        <Tile pillar={pillar} bg={colors.tile} color={colors.icon} size={42} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title.3" accessibilityRole="header" style={{ color: colors.title }}>{title}</Text>
          <Text variant="footnote" style={{ color: colors.body }}>{body}</Text>
        </View>
      </View>
      <Pressable
        testID="home-primary-action"
        accessibilityRole="button"
        accessibilityLabel={action}
        onPress={onPress}
        style={({ pressed }) => ({ minHeight: 44, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: colors.button, opacity: pressed ? 0.88 : 1 })}
      >
        <Text variant="headline" align="center" style={{ color: colors.buttonText, flexShrink: 1 }}>{action}</Text>
        <Ionicons name="chevron-forward" size={15} color={colors.buttonText} />
      </Pressable>
    </View>
  );
}

/** A day that counts. Nothing to press: the day is finished whether or not anything else is done. */
export function SuccessCard({ title, body }: { title: string; body: string }) {
  return (
    <View testID="home-success" accessible style={{ minHeight: 88, borderRadius: 18, padding: 15, gap: 4, backgroundColor: TILE.success }}>
      <Text variant="title.3" color="text.success">{title}</Text>
      <Text variant="callout">{body}</Text>
    </View>
  );
}

/** One of the other activities. `done` comes only from the server. */
export function ActivityLine({ pillar, title, body, done, doneLabel, onPress }: {
  pillar: GoalPillar;
  title: string;
  body: string;
  done: boolean;
  /** Read after the title when done, so the check mark isn't the only sign. */
  doneLabel: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const tile = ROW_TILE[pillar];
  return (
    <Pressable
      testID={`home-row-${pillar}`}
      accessibilityRole="button"
      accessibilityLabel={[title, done ? doneLabel : null, body].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 11, paddingLeft: 9, paddingRight: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: theme.colors["border.subtle"], backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.88 : 1 })}
    >
      <Tile pillar={pillar} bg={tile.bg} color={tile.icon} size={36} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="headline">{title}</Text>
        <Text variant="footnote" color="text.secondary">{body}</Text>
      </View>
      <Ionicons name={done ? "checkmark-sharp" : "chevron-forward"} size={done ? 20 : 17} color={theme.colors[done ? "text.success" : "text.secondary"]} />
    </Pressable>
  );
}

/** The contextual card under the rows: the next alarm, the weekly goal or the library. */
export function InfoTile({ label, title, action, purple, onPress }: { label: string; title: string; action: string; purple?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID="home-tile"
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${title}. ${action}`}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 58, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: purple ? TILE.confess : TILE.info, opacity: pressed ? 0.88 : 1 })}
    >
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="footnote" color="text.secondary">{label}</Text>
        <Text variant="headline">{title}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <Text variant="callout" color="text.link">{action}</Text>
        <Ionicons name="chevron-forward" size={14} color={theme.colors["text.link"]} />
      </View>
    </Pressable>
  );
}

/** "Next alarm, tomorrow at 6:30 AM" under a finished day. */
export function AlarmLine({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable testID="home-alarm-line" accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
      <Text variant="callout" color="text.secondary" align="center" style={{ flexShrink: 1 }}>{label}</Text>
      <Ionicons name="chevron-forward" size={13} color={theme.colors["text.secondary"]} />
    </Pressable>
  );
}

/** Whether today counts. One activity is enough, and only the server says so. */
export function CountsBanner({ label, active }: { label: string; active: boolean }) {
  const theme = useTheme();
  return (
    <View testID="home-today-counts" accessible accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 7, minHeight: 30, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, backgroundColor: active ? TILE.success : TILE.info }}>
      {active ? <Ionicons name="checkmark-sharp" size={14} color={theme.colors["text.success"]} /> : null}
      <Text variant="label" color={active ? "text.success" : "text.link"} style={{ flexShrink: 1 }}>{label}</Text>
    </View>
  );
}
