import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ColorRole } from "@/lib/contracts/tokens";

import { Button } from "./Button";
import { Text } from "./Text";
import { useTheme } from "./theme";

export type AnswerFeedback = "correct" | "close" | "tryAgain";

// Figma draws correct on soft green and "try again" on warm cream (supportive, never alarming red).
const LOOK: Record<AnswerFeedback, { bg: ColorRole; title: "text.success" | "text.accent" | "text.link"; icon: React.ComponentProps<typeof Ionicons>["name"] }> = {
  correct: { bg: "bg.success", title: "text.success", icon: "checkmark-circle" },
  close: { bg: "bg.info", title: "text.link", icon: "ellipse-outline" },
  tryAgain: { bg: "bg.streak", title: "text.accent", icon: "refresh-circle" },
};

export interface AnswerFeedbackSheetProps {
  state: AnswerFeedback;
  /** One supportive line ("Great recall! Let's build on that phrase."). Already translated. Defaults per state. */
  message?: string;
  /** Shown when the answer was not right ("The correct word is loved."). Already translated. */
  correction?: string;
  /** The companion's still for the state, in a white circle (static art). */
  art?: React.ReactNode;
  /** The one next step ("Next phrase", "Try again"). Already translated. */
  actionLabel: string;
  onAction: () => void;
  /** An optional quiet link ("Read the full verse"). Already translated. */
  secondaryLabel?: string;
  onSecondary?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The panel docked at the bottom of a lesson after an answer, in three
 * states: correct (soft green), close (soft blue) and try again (warm cream).
 * Figma draws the feedback inline (`015 …/03`, `/04`: the dove in a white
 * circle on a tinted card, then the footer button); this docks the same
 * pieces in one panel so the button stays in reach.
 *
 * It is not a modal window: the screen places it at its bottom edge, so it
 * can never sit over a ringing alarm. The tone is never the only signal:
 * each state has its own title and icon.
 */
export function AnswerFeedbackSheet({
  state,
  message,
  correction,
  art,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  testID,
  style,
}: AnswerFeedbackSheetProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const look = LOOK[state];
  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      style={[
        {
          gap: theme.space[4],
          paddingHorizontal: theme.layout.screenPadding,
          paddingTop: theme.space[5],
          paddingBottom: Math.max(insets.bottom, theme.space[5]),
          borderTopLeftRadius: theme.radius.xl,
          borderTopRightRadius: theme.radius.xl,
          backgroundColor: theme.colors[look.bg],
        },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[4] }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: theme.colors["bg.surface"],
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {art ?? <Ionicons name={look.icon} size={30} color={theme.colors[look.title]} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title.3" color={look.title} accessibilityRole="header">
            {t(`ui.feedback.${state}.title`)}
          </Text>
          <Text variant="body">{message ?? t(`ui.feedback.${state}.message`)}</Text>
          {correction ? (
            <Text variant="callout" color="text.success">
              {correction}
            </Text>
          ) : null}
        </View>
      </View>
      <Button label={actionLabel} onPress={onAction} testID={testID ? `${testID}-action` : undefined} />
      {secondaryLabel && onSecondary ? (
        <Button variant="ghost" label={secondaryLabel} onPress={onSecondary} fullWidth />
      ) : null}
    </View>
  );
}
