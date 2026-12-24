import React from "react";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { AlarmSafeModal } from "../AlarmSafeModal";

import { Button } from "./Button";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface ConfirmDialogProps {
  visible: boolean;
  /** Already translated. */
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** A destructive confirm (delete, discard) uses the retry colour, never the brand blue. */
  destructive?: boolean;
  /** A second, riskier way on, between the confirm and the cancel ("Sign out anyway"). */
  other?: { label: string; onPress: () => void };
  testID?: string;
}

/**
 * A centred confirmation card over a dimmed backdrop (discard changes, delete
 * an alarm). Built on `AlarmSafeModal`, so it hides itself while an alarm
 * rings (QA-02). Cancel is always the safe, quiet choice.
 */
export function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel, onConfirm, onCancel, destructive, other, testID }: ConfirmDialogProps) {
  const theme = useTheme();
  return (
    <AlarmSafeModal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <View style={[styles.root, { padding: theme.layout.screenPadding }]} testID={testID}>
        <Pressable haptic="none" style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onCancel} accessibilityRole="button" accessibilityLabel={cancelLabel} />
        <View
          accessibilityViewIsModal
          style={{
            width: "100%",
            maxWidth: 400,
            gap: theme.space[4],
            padding: theme.space[6],
            borderRadius: theme.radius.xl,
            backgroundColor: theme.colors["bg.surface"],
            boxShadow: theme.elevation[2],
          }}
        >
          <View style={{ gap: theme.space[2] }}>
            <Text variant="title.3" accessibilityRole="header">
              {title}
            </Text>
            {message ? (
              <Text variant="body" color="text.secondary">
                {message}
              </Text>
            ) : null}
          </View>
          {destructive ? (
            <View style={{ gap: theme.space[2] }}>
              <Button haptic="none" variant="secondary" label={cancelLabel} onPress={onCancel} fullWidth testID={testID ? `${testID}-cancel` : undefined} />
              <Button variant="danger" label={confirmLabel} onPress={onConfirm} fullWidth testID={testID ? `${testID}-confirm` : undefined} />
            </View>
          ) : (
            <View style={{ gap: theme.space[2] }}>
              <Button label={confirmLabel} onPress={onConfirm} testID={testID ? `${testID}-confirm` : undefined} />
              {other ? <Button haptic="none" variant="danger" label={other.label} onPress={other.onPress} fullWidth testID={testID ? `${testID}-other` : undefined} /> : null}
              <Button haptic="none" variant="ghost" label={cancelLabel} onPress={onCancel} fullWidth testID={testID ? `${testID}-cancel` : undefined} />
            </View>
          )}
        </View>
      </View>
    </AlarmSafeModal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: {
    backgroundColor: "rgba(25, 56, 75, 0.45)",
  },
});
