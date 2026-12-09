import { Image } from "expo-image";
import React, { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { NATIVE_DRIVER, useTheme } from "@/components/ui";
import { ScenePlaceholder } from "@/features/home/ScenePlaceholder";

// The founder-approved dove still (D-022).
const DOVE = require("@/assets/rive/fallback/dove-idle.png");

/** The companion contract's arrival timeout: the step never waits longer than this. */
export const ARRIVAL_TIMEOUT_MS = 4000;

/**
 * Stands in for A4's `<MeetCompanionStep onDone />` (BW-G2-06) with the same
 * props: the Ark rail at first light, and the dove hopping up onto it from
 * below frame (DESIGN_DIRECTION §4.2 step 3). Only the companion bounces
 * (tokens `spring.companion`); with Reduce Motion it fades in. Calls `onDone`
 * when the arrival ends, or after the timeout.
 */
export function MeetCompanionPlaceholder({ onDone, caption }: { onDone: () => void; caption: string }) {
  const theme = useTheme();
  const [arrive] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onDone();
    };
    const timeout = setTimeout(finish, ARRIVAL_TIMEOUT_MS);
    const anim = theme.reducedMotion
      ? Animated.timing(arrive, { toValue: 1, duration: theme.motion.duration.slow, useNativeDriver: NATIVE_DRIVER })
      : Animated.sequence([
          Animated.delay(500),
          Animated.spring(arrive, { toValue: 1, ...theme.motion.spring.companion, useNativeDriver: NATIVE_DRIVER }),
        ]);
    anim.start(() => finish());
    return () => {
      clearTimeout(timeout);
      anim.stop();
    };
    // onDone is read once: the arrival happens once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrive, theme.reducedMotion]);

  const translateY = theme.reducedMotion ? 0 : arrive.interpolate({ inputRange: [0, 1], outputRange: [120, 0] });

  return (
    <View testID="meet-companion-scene">
      <ScenePlaceholder caption={caption} />
      <Animated.View pointerEvents="none" style={[styles.dove, { opacity: arrive, transform: [{ translateY }] }]}>
        <Image source={DOVE} style={styles.image} contentFit="contain" accessible={false} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Stands on the deck rail (the rail is the bottom 56 pt of the scene).
  dove: {
    position: "absolute",
    right: 24,
    bottom: 30,
  },
  image: {
    width: 150,
    height: 150,
  },
});
