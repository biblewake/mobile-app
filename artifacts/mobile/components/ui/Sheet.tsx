import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Platform, StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { AlarmSafeModal } from "../AlarmSafeModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ARRIVE_SPRING, EASE_EXIT, NATIVE_DRIVER } from "./motion";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  /**
   * Once the sheet has really left the screen. Open another modal from here, never together with
   * closing this one: iPhone ignores a modal that is shown while another is still up, and the screen
   * is then left without a working button.
   */
  onClosed?: () => void;
  /** Already translated. */
  title?: string;
  /** Read for the backdrop, which closes the sheet ("Close"). Already translated. */
  closeLabel: string;
  children: React.ReactNode;
  testID?: string;
}

/**
 * A bottom sheet over a dimmed backdrop: feedback after an answer, the
 * readiness explainer, small pickers. Springs up from the bottom; with
 * Reduce Motion it fades. Tapping the backdrop closes it.
 *
 * Never used over the alarm layer: the root layout draws nothing over a
 * ringing alarm (navigation contract §3.4).
 */
/** If iPhone never reports the dismissal (it was hidden for an alarm, say), go on after this. */
const CLOSED_FALLBACK_MS = 600;

/** The kit name for `Sheet` (G3.5 component kit). */
export { Sheet as BottomSheet };

export function Sheet({ visible, onClose, onClosed, title, closeLabel, children, testID }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const offscreen = Dimensions.get("window").height;
  const progress = useState(() => new Animated.Value(0))[0];
  const [mounted, setMounted] = useState(visible);
  // Mount as soon as it is asked for; unmount only after the exit animation.
  if (visible && !mounted) setMounted(true);

  const closing = useRef(false);
  const fallback = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useRef(onClosed);
  useEffect(() => { notify.current = onClosed; });
  /** At most once per closing, whichever says so first. */
  const closed = useCallback(() => {
    if (!closing.current) return;
    closing.current = false;
    clearTimeout(fallback.current);
    notify.current?.();
  }, []);
  useEffect(() => () => clearTimeout(fallback.current), []);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      closing.current = false;
      clearTimeout(fallback.current);
      const anim = theme.reducedMotion
        ? Animated.timing(progress, { toValue: 1, duration: theme.motion.duration.base, useNativeDriver: NATIVE_DRIVER })
        : Animated.spring(progress, { toValue: 1, ...ARRIVE_SPRING, useNativeDriver: NATIVE_DRIVER });
      anim.start();
      return () => anim.stop();
    }
    const anim = Animated.timing(progress, {
      toValue: 0,
      duration: theme.motion.duration.base,
      easing: EASE_EXIT,
      useNativeDriver: NATIVE_DRIVER,
    });
    anim.start(({ finished }) => {
      if (!finished) return;
      setMounted(false);
      closing.current = true;
      // iPhone says when it is gone (onDismiss). Elsewhere the next tick is late enough.
      fallback.current = setTimeout(closed, Platform.OS === "ios" ? CLOSED_FALLBACK_MS : 0);
    });
    return () => anim.stop();
  }, [visible, mounted, progress, closed, theme.reducedMotion, theme.motion.duration.base]);

  const translateY = theme.reducedMotion
    ? 0
    : progress.interpolate({ inputRange: [0, 1], outputRange: [offscreen * 0.6, 0], extrapolateRight: "extend" });

  return (
    <AlarmSafeModal visible={mounted} transparent animationType="none" onRequestClose={onClose} onDismiss={closed} statusBarTranslucent>
      <View style={styles.root} testID={testID}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]}>
          <Pressable haptic="none"
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
          />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors["bg.surface"],
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
              paddingHorizontal: theme.layout.screenPadding,
              paddingTop: theme.space[3],
              paddingBottom: Math.max(insets.bottom, theme.space[5]),
              gap: theme.space[4],
              boxShadow: theme.elevation[2],
              opacity: theme.reducedMotion ? progress : 1,
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors["border.subtle"], borderRadius: theme.radius.pill }]} />
          {title ? (
            <Text variant="title.2" accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {children}
        </Animated.View>
      </View>
    </AlarmSafeModal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    backgroundColor: "rgba(25, 56, 75, 0.45)", // text.primary ink (#19384B) at 45%
  },
  sheet: {
    maxHeight: "90%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 5,
  },
});
