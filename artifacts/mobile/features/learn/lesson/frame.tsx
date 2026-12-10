import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";

import { Button, Card, ProgressBar, Screen, Text, useTheme } from "@/components/ui";
import { Haptics } from "@/lib/haptics";

/**
 * The lesson chrome (DESIGN_DIRECTION §4.3): close ✕ top-left, a thin progress bar, one prompt
 * per screen and the primary button pinned to the bottom. No hearts or lives.
 */
export function LessonHeader({ progress, onClose, closeLabel }: { progress: number; onClose: () => void; closeLabel: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
      <Pressable
        testID="lesson-close"
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        onPress={onClose}
        hitSlop={12}
        style={{ minWidth: theme.touchTarget.min, minHeight: theme.touchTarget.min, justifyContent: "center" }}
      >
        <Ionicons name="close" size={30} color={theme.colors["text.secondary"]} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <ProgressBar progress={progress} />
      </View>
    </View>
  );
}

export interface ExerciseFrameProps {
  header: React.ReactNode;
  prompt: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  testID?: string;
}

/** One exercise screen: the chrome, the prompt as the screen's heading, the body and the footer. */
export function ExerciseFrame({ header, prompt, children, footer, testID }: ExerciseFrameProps) {
  return (
    <Screen testID={testID} footer={footer}>
      {header}
      <Text variant="title.2" accessibilityRole="header">
        {prompt}
      </Text>
      {children}
    </Screen>
  );
}

export type FeedbackTone = "success" | "retry";

/**
 * The feedback panel that takes the footer's place after a check (§4.3): olive for a pass, soft
 * clay for a miss with the right text in full. No red ✕, no error buzz.
 */
export function FeedbackPanel({
  tone,
  title,
  children,
  actionLabel,
  onAction,
}: {
  tone: FeedbackTone;
  title: string;
  children?: React.ReactNode;
  actionLabel: string;
  onAction: () => void;
}) {
  const theme = useTheme();
  React.useEffect(() => {
    if (tone === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [tone]);
  return (
    <Card tone={tone === "success" ? "bg.success" : "bg.retry"} testID={`lesson-feedback-${tone}`}>
      <View style={{ gap: theme.space[3] }} accessibilityLiveRegion="polite">
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <Ionicons
            name={tone === "success" ? "checkmark-circle" : "book"}
            size={24}
            color={theme.colors[tone === "success" ? "text.success" : "text.retry"]}
          />
          <Text variant="headline" color={tone === "success" ? "text.success" : "text.retry"} style={{ flex: 1 }}>
            {title}
          </Text>
        </View>
        {children}
        <Button testID="lesson-feedback-continue" label={actionLabel} onPress={onAction} />
      </View>
    </Card>
  );
}
