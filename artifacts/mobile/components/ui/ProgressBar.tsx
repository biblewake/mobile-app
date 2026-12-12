import React from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import type { ColorRole } from "@/lib/contracts/tokens";
import { clampProgress } from "@/lib/ui/typography";

import { useAnimatedNumber } from "./motion";
import { useTheme } from "./theme";

export type ProgressFill = Extract<ColorRole, "fill.brand" | "fill.brandBright" | "fill.success" | "fill.streak" | "fill.milestone">;

export interface ProgressBarProps {
  /** 0–1. Values outside are clamped: the bar never shows more than full. */
  progress: number;
  fill?: ProgressFill;
  /** The track under the fill. Default `fill.track`; a success surface uses `fill.successTrack` (Figma Journey tile). */
  track?: Extract<ColorRole, "fill.track" | "fill.successTrack">;
  /** Tick marks that split the bar into equal parts (the readiness bar uses 3). */
  segments?: number;
  height?: number;
  /** Read by screen readers, already translated ("35 of 60"). */
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A rounded progress bar. Figma's is thin (5 pt, success green on the track
 * colour); a bar 12 pt or taller also gets a highlight along the top of the
 * fill, like a game bar. The fill eases to its new value; with Reduce Motion
 * it jumps.
 */
export function ProgressBar({ progress, fill = "fill.success", track = "fill.track", segments, height = 5, accessibilityLabel, testID, style }: ProgressBarProps) {
  const theme = useTheme();
  const value = clampProgress(progress);
  const animated = useAnimatedNumber(value, { reducedMotion: theme.reducedMotion });
  const width = animated.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const ticks = segments && segments > 1 ? Array.from({ length: segments - 1 }, (_, i) => (i + 1) / segments) : [];

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[
        styles.track,
        { height, borderRadius: theme.radius.pill, backgroundColor: theme.colors[track] },
        style,
      ]}
    >
      <Animated.View style={[styles.fill, { width, borderRadius: theme.radius.pill, backgroundColor: theme.colors[fill] }]}>
        {/* The highlight: a lighter strip along the top of the fill (thick bars only). */}
        {height >= 12 ? (
          <View
            style={[
              styles.shine,
              { top: height * 0.22, height: Math.max(3, height * 0.2), borderRadius: theme.radius.pill, left: height / 2, right: height / 2 },
            ]}
          />
        ) : null}
      </Animated.View>
      {ticks.map((at) => (
        <View
          key={at}
          style={[styles.tick, { left: `${at * 100}%`, backgroundColor: theme.colors["bg.surface"] }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: "100%",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
  },
  shine: {
    position: "absolute",
    backgroundColor: "rgba(255, 255, 255, 0.3)",
  },
  tick: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 3,
    marginLeft: -1.5,
  },
});
