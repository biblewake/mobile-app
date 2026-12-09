import React from "react";
import { Animated, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { clampProgress } from "@/lib/ui/typography";

import { useAnimatedNumber } from "./motion";
import type { ProgressFill } from "./ProgressBar";
import { useTheme } from "./theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface ProgressRingProps {
  /** 0–1, clamped. */
  progress: number;
  size?: number;
  strokeWidth?: number;
  fill?: ProgressFill;
  /** Shown in the middle: an icon or a number. */
  children?: React.ReactNode;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A ring that fills clockwise from the top: a pillar goal on Home, a review
 * count. A full ring gets a solid centre so "done" reads at a glance.
 */
export function ProgressRing({
  progress,
  size = 56,
  strokeWidth = 7,
  fill = "fill.brand",
  children,
  accessibilityLabel,
  testID,
  style,
}: ProgressRingProps) {
  const theme = useTheme();
  const value = clampProgress(progress);
  const animated = useAnimatedNumber(value, { reducedMotion: theme.reducedMotion });
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashoffset = animated.interpolate({ inputRange: [0, 1], outputRange: [circumference, 0] });
  const done = value >= 1;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[{ width: size, height: size }, style]}
    >
      <Svg width={size} height={size} style={{ transform: [{ rotate: "-90deg" }] }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={theme.colors["bg.sunken"]}
          strokeWidth={strokeWidth}
          fill={done ? theme.colors["bg.success"] : "none"}
        />
        {/* react-native-web can't take an animated SVG prop, so the web ring draws its final value. */}
        {Platform.OS === "web" ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={theme.colors[fill]}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - value)}
            fill="none"
          />
        ) : (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={theme.colors[fill]}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={dashoffset}
            fill="none"
          />
        )}
      </Svg>
      {children ? <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
});
