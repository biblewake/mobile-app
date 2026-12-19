import React from "react";
import { Pressable as NativePressable, Switch as NativeSwitch } from "react-native";

import { Haptics } from "@/lib/haptics";
import { withTapFeedback } from "@/lib/hapticsAdapter";

export type TapHaptic = "medium" | "none";

function mediumImpact() {
  return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
}

type HapticProps = { haptic?: TapHaptic };

export const Pressable = React.forwardRef<
  React.ComponentRef<typeof NativePressable>,
  React.ComponentPropsWithoutRef<typeof NativePressable> & HapticProps
>(function Pressable({ haptic = "medium", disabled, onPress, onLongPress, ...props }, ref) {
  const enabled = haptic === "medium" && !disabled;
  return (
    <NativePressable
      {...props}
      ref={ref}
      disabled={disabled}
      onPress={withTapFeedback(onPress, enabled, mediumImpact)}
      onLongPress={withTapFeedback(onLongPress, enabled, mediumImpact)}
    />
  );
});

export const Switch = React.forwardRef<
  React.ComponentRef<typeof NativeSwitch>,
  React.ComponentPropsWithoutRef<typeof NativeSwitch>
>(function Switch({ onValueChange, disabled, ...props }, ref) {
  return (
    <NativeSwitch
      {...props}
      ref={ref}
      disabled={disabled}
      onValueChange={withTapFeedback(onValueChange, !disabled, mediumImpact)}
    />
  );
});
