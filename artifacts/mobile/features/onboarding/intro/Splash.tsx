/**
 * 01 Splash: solid blue, the dove peeks in from the right, then the blue sweeps away to the welcome
 * screen underneath. Under two seconds, once per launch, never with Reduce Motion, and a tap ends it.
 */
import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";

import { NATIVE_DRIVER, Text, useTheme } from "@/components/ui";
import { EASE_ENTER, EASE_EXIT } from "@/components/ui/motion";
import { Art } from "@/features/art/Art";

let played = false;

export function Splash() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [visible, setVisible] = useState(!played);
  const peek = useState(() => new Animated.Value(0))[0];
  const sweep = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    // No early return: if the effect runs twice, the second run must still end the splash.
    played = true;
    let active = true;
    const done = () => {
      if (active) setVisible(false);
    };
    const step = (value: Animated.Value, toValue: number, duration: number, delay: number, easing = EASE_ENTER) =>
      Animated.timing(value, { toValue, duration, delay, easing, useNativeDriver: NATIVE_DRIVER });
    const run = Animated.sequence([step(peek, 1, 400, 300), step(peek, 0, 300, 500, EASE_EXIT), step(sweep, 1, 350, 0)]);
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduced) => {
        if (!active) return;
        if (reduced) done();
        else run.start(done);
      });
    return () => {
      active = false;
      run.stop();
    };
  }, [peek, sweep]);

  if (!visible) return null;
  return (
    <Animated.View
      testID="onboarding-splash"
      style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: colors["fill.brandBright"], transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, -width] }) }] }]}
    >
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setVisible(false)}>
        <Animated.View style={{ position: "absolute", right: -130, top: "26%", transform: [{ translateX: peek.interpolate({ inputRange: [0, 1], outputRange: [340, 0] }) }, { rotate: "-16deg" }] }}>
          <Art name="M03-wave" height={400} />
        </Animated.View>
        <Text variant="display.headline" align="center" color="text.onBrand" style={{ position: "absolute", left: 24, right: 24, bottom: "11%" }}>{t("home.v2.appTitle")}</Text>
      </Pressable>
    </Animated.View>
  );
}
