import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import { NATIVE_DRIVER, Text, usePressMotion, useTheme } from "@/components/ui";
import type { PathNodeState } from "@/lib/learn/path";

export const NODE_SIZE = 72;
const LIP = 7;

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export interface PathNodeButtonProps {
  state: PathNodeState;
  icon: IconName;
  /** Read by screen readers, already translated. */
  accessibilityLabel: string;
  onPress: () => void;
  /** The current node shows the bobbing "Start" callout above it. */
  calloutLabel?: string;
  testID?: string;
}

/**
 * One stop on the unit path: a round game button on a thick lip that pushes
 * down when tapped (Duolingo's path, DESIGN_DIRECTION §4.3).
 * - current: olive, in a soft olive ring, with the "Start" callout
 * - done: dawn gold with a check
 * - locked: sunken grey with a lock
 * The state is in the icon and the label, never in colour alone.
 */
export function PathNodeButton({ state, icon, accessibilityLabel, onPress, calloutLabel, testID }: PathNodeButtonProps) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({ reducedMotion: theme.reducedMotion, haptic: "light" });
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, LIP] });
  const c = theme.colors;
  const face = state === "current" ? c["fill.brand"] : state === "done" ? c["fill.milestone"] : c["bg.sunken"];
  const lip = state === "current" ? c["fill.brandLip"] : state === "done" ? c["fill.milestone"] : c["border.subtle"];
  // White on olive passes; on dawn gold the ink colour does (white would be about 2:1).
  const iconColor = state === "current" ? c["text.onBrand"] : state === "done" ? c["text.primary"] : c["text.secondary"];

  const button = (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: state === "locked" }}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      hitSlop={8}
      style={{ width: NODE_SIZE, height: NODE_SIZE + LIP }}
    >
      <View style={[styles.lip, { top: LIP, backgroundColor: lip }]}>
        {/* A darker edge for any face colour without a lip token. */}
        {state === "done" ? <View style={[StyleSheet.absoluteFill, styles.shade]} /> : null}
      </View>
      <Animated.View style={[styles.face, { backgroundColor: face, transform: [{ translateY }] }]}>
        <View style={styles.shine} />
        <Ionicons name={icon} size={32} color={iconColor} />
      </Animated.View>
    </Pressable>
  );

  if (state !== "current") return button;
  return (
    <View style={styles.currentWrap}>
      {calloutLabel ? <StartCallout label={calloutLabel} /> : null}
      <View style={[styles.ring, { borderColor: c["bg.success"] }]}>{button}</View>
    </View>
  );
}

/** The "Start" bubble over the current node. It bobs gently, and holds still with Reduce Motion. */
function StartCallout({ label }: { label: string }) {
  const theme = useTheme();
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (theme.reducedMotion) {
      bob.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 700, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(bob, { toValue: 0, duration: 700, useNativeDriver: NATIVE_DRIVER }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob, theme.reducedMotion]);
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });

  return (
    <Animated.View pointerEvents="none" style={[styles.callout, { transform: [{ translateY }] }]}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: theme.colors["bg.surface"],
            borderColor: theme.colors["border.subtle"],
            borderRadius: theme.radius.md,
          },
        ]}
      >
        <Text variant="headline" color="text.success">
          {label}
        </Text>
      </View>
      <View style={[styles.tail, { borderTopColor: theme.colors["border.subtle"] }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lip: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: NODE_SIZE / 2,
    overflow: "hidden",
  },
  shade: {
    backgroundColor: "rgba(31, 42, 51, 0.22)",
  },
  face: {
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  // The game highlight across the top of the face.
  shine: {
    position: "absolute",
    top: 8,
    left: 16,
    right: 16,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  currentWrap: {
    alignItems: "center",
  },
  ring: {
    padding: 6,
    borderWidth: 6,
    borderRadius: (NODE_SIZE + 24) / 2,
  },
  callout: {
    alignItems: "center",
    marginBottom: 6,
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 2,
  },
  tail: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 8,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
});
