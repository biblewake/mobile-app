import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Text } from "./Text";
import { useTheme } from "./theme";

export type ActivityState = "done" | "next" | "pending";

export interface ActivityRowProps {
  /** Already translated ("Memorize"). */
  title: string;
  /** Already translated ("John 3:16 · Rooted in the Word"). */
  subtitle?: string;
  /** Upper-cased under the subtitle on the `next` row ("Continue · 3 min"). Already translated. */
  meta?: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  state: ActivityState;
  onPress?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * One of Home's "Today in the Word" rows (Figma `12:38`, `12:58`, `12:76`):
 * - done: white, a green icon tile and a check at the end;
 * - next: the one emphasized action, on the brand fill, taller, with a meta line;
 * - pending: white, a blue icon tile and a chevron.
 * Done comes only from the server (never a local checkbox).
 */
export function ActivityRow({ title, subtitle, meta, icon, state, onPress, testID, style }: ActivityRowProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = state === "next";
  const done = state === "done";
  const stateLabel = done ? t("ui.activity.done") : next ? t("ui.activity.next") : t("ui.activity.pending");
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={[title, subtitle, stateLabel].filter(Boolean).join(", ")}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[3],
          minHeight: next ? 76 : 58,
          paddingHorizontal: theme.space[3],
          paddingVertical: theme.space[2],
          borderRadius: theme.radius.lg,
          backgroundColor: next ? theme.colors["fill.brand"] : theme.colors["bg.surface"],
          borderWidth: next ? 0 : 1,
          borderColor: theme.colors["border.subtle"],
          opacity: pressed ? 0.88 : 1,
        },
        style,
      ]}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.radius.md,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: next ? theme.colors["fill.brandTile"] : done ? theme.colors["bg.success"] : theme.colors["bg.info"],
        }}
      >
        <Ionicons
          name={icon}
          size={20}
          color={next ? theme.colors["text.onBrand"] : done ? theme.colors["text.success"] : theme.colors["text.link"]}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" color={next ? "text.onBrand" : "text.primary"}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color={next ? "text.onBrand" : "text.secondary"} style={next ? { opacity: 0.9 } : undefined} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {next && meta ? (
          <Text variant="eyebrow" color="text.onBrand">
            {meta}
          </Text>
        ) : null}
      </View>
      {done ? (
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors["bg.success"],
            borderWidth: 1.5,
            borderColor: theme.colors["fill.success"],
          }}
        >
          <Ionicons name="checkmark" size={15} color={theme.colors["text.success"]} />
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={20} color={next ? theme.colors["text.onBrand"] : theme.colors["text.secondary"]} />
      )}
    </Pressable>
  );
}
