/**
 * Game-feel motion for the shared UI (BW-G2-03, D-020).
 *
 * Built on React Native's own `Animated` (native driver on iOS and Android),
 * so it needs no extra native module and works the same on web.
 *
 * Rules from the tokens contract (motion, reducedMotion):
 * - UI moves in short, eased slides and fades; only the companion bounces.
 *   Presses use a stiff spring with no overshoot: it feels physical, not bouncy.
 * - With the OS Reduce Motion setting on, slides and pops become fades or
 *   instant changes. Press feedback stays (it is feedback, not motion), but
 *   without the spring.
 */
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native";

import { motion } from "@/lib/contracts/tokens";
import { Haptics } from "@/lib/haptics";

/** The JS driver is the only one on web. */
export const NATIVE_DRIVER = Platform.OS !== "web";

/** Stiff, critically damped: snaps down under the finger, no wobble. */
export const PRESS_SPRING = { stiffness: 900, damping: 60, mass: 1 } as const;

/** For things that arrive (a sheet, a filled ring): settles quickly, a hint of overshoot at most. */
export const ARRIVE_SPRING = { stiffness: 260, damping: 26, mass: 1 } as const;

export const EASE_STANDARD = Easing.bezier(...motion.easing.standard);
export const EASE_ENTER = Easing.bezier(...motion.easing.enter);
export const EASE_EXIT = Easing.bezier(...motion.easing.exit);

/** Whether the OS Reduce Motion setting is on. Updates when the user changes it. */
export function useReducedMotionSetting(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

export type PressHaptic = "none" | "selection" | "light" | "medium";

function firePressHaptic(kind: PressHaptic) {
  if (kind === "none") return;
  const run =
    kind === "selection"
      ? Haptics.selectionAsync()
      : Haptics.impactAsync(kind === "light" ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
  run.catch(() => {});
}

/**
 * Press state for a pressable: `pressed` goes 0 → 1 on press-in and back on
 * release. Components map it to a push-down (`translateY` by the press lip)
 * or a small scale.
 */
export function usePressMotion({ reducedMotion, haptic = "light", disabled = false }: {
  reducedMotion: boolean;
  haptic?: PressHaptic;
  disabled?: boolean;
}) {
  const pressed = useState(() => new Animated.Value(0))[0];

  return useMemo(() => {
    const to = (value: number) => {
      if (reducedMotion) {
        pressed.setValue(value);
        return;
      }
      Animated.spring(pressed, { toValue: value, ...PRESS_SPRING, useNativeDriver: NATIVE_DRIVER }).start();
    };
    return {
      pressed,
      onPressIn: () => {
        if (disabled) return;
        firePressHaptic(haptic);
        to(1);
      },
      onPressOut: () => to(0),
    };
  }, [pressed, reducedMotion, haptic, disabled]);
}

/**
 * A value that animates to `target` whenever it changes (progress fills,
 * counters). With reduced motion it jumps. `useNativeDriver` is off because
 * widths and SVG props are layout or JS-driven properties.
 */
export function useAnimatedNumber(target: number, { reducedMotion, duration = motion.duration.slow }: {
  reducedMotion: boolean;
  duration?: number;
}) {
  const value = useState(() => new Animated.Value(target))[0];
  useEffect(() => {
    if (reducedMotion) {
      value.setValue(target);
      return;
    }
    const anim = Animated.timing(value, { toValue: target, duration, easing: EASE_STANDARD, useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [target, reducedMotion, duration, value]);
  return value;
}
