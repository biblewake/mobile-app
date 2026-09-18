import { Platform } from "react-native";
import * as ExpoHaptics from "expo-haptics";

const isAndroid = Platform.OS === "android";

export const Haptics = {
  ImpactFeedbackStyle: ExpoHaptics.ImpactFeedbackStyle,
  NotificationFeedbackType: ExpoHaptics.NotificationFeedbackType,

  impactAsync: (style: ExpoHaptics.ImpactFeedbackStyle): Promise<void> =>
    isAndroid ? Promise.resolve() : ExpoHaptics.impactAsync(style),

  notificationAsync: (
    type: ExpoHaptics.NotificationFeedbackType,
  ): Promise<void> =>
    isAndroid ? Promise.resolve() : ExpoHaptics.notificationAsync(type),

  selectionAsync: (): Promise<void> =>
    isAndroid ? Promise.resolve() : ExpoHaptics.selectionAsync(),
};