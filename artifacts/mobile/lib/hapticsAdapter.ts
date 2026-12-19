export interface HapticsModule {
  ImpactFeedbackStyle: typeof import("expo-haptics").ImpactFeedbackStyle;
  NotificationFeedbackType: typeof import("expo-haptics").NotificationFeedbackType;
  impactAsync: (
    style: import("expo-haptics").ImpactFeedbackStyle,
  ) => Promise<void>;
  notificationAsync: (
    type: import("expo-haptics").NotificationFeedbackType,
  ) => Promise<void>;
  selectionAsync: () => Promise<void>;
}

export function createHapticsAdapter(
  platform: string,
  nativeHaptics: HapticsModule,
): HapticsModule {
  const disabled = platform === "web";

  return {
    ImpactFeedbackStyle: nativeHaptics.ImpactFeedbackStyle,
    NotificationFeedbackType: nativeHaptics.NotificationFeedbackType,
    impactAsync: (style) =>
      disabled ? Promise.resolve() : nativeHaptics.impactAsync(style),
    notificationAsync: (type) =>
      disabled ? Promise.resolve() : nativeHaptics.notificationAsync(type),
    selectionAsync: () =>
      disabled ? Promise.resolve() : nativeHaptics.selectionAsync(),
  };
}
/** A confirmed tap dispatches immediately. Feedback never gates the action. */
export function withTapFeedback<T>(
  handler: ((value: T) => void) | null | undefined,
  enabled: boolean,
  impact: () => Promise<void>,
) {
  if (!handler || !enabled) return handler;
  return (value: T) => {
    handler(value);
    try {
      void impact().catch(() => {});
    } catch {
      // The device may not support the feedback module.
    }
  };
}
