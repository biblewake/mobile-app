import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, StyleSheet, View } from "react-native";

import { Button, Card, NATIVE_DRIVER, Text, useTheme } from "@/components/ui";
import { ScenePlaceholder } from "@/features/home/ScenePlaceholder";

const DOVE_READY = require("@/assets/rive/fallback/dove-ready.png");
const DOVE_IDLE = require("@/assets/rive/fallback/dove-idle.png");

/** The intro flight's away time: under a minute, never a forced wait (flight contract). */
const AWAY_MS = 2500;

type Phase = "ready" | "flying" | "back";

/**
 * Stands in for A4's `<IntroFlightStep onDone />` (BW-G2-06) with the same
 * props. The beats of DESIGN_DIRECTION §4.2 step 9: "Let {{name}} fly", the
 * dove takes off over the water, a calm "on the way" with no countdown, the
 * landing, and the first keepsake. No settlement here: A4's step claims
 * `intro_claimed` through the settlement client.
 */
export function IntroFlightPlaceholder({ name, onDone, doneLabel }: { name: string; onDone: () => void; doneLabel: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("ready");
  const [away] = useState(() => new Animated.Value(0));

  // Each phase owns one animation. (Stopping an animation stops its value, so
  // the take-off's cleanup must never run after the landing has started.)
  useEffect(() => {
    if (phase === "ready") return;
    const anim =
      phase === "flying"
        ? Animated.timing(away, { toValue: 1, duration: theme.reducedMotion ? theme.motion.duration.base : 1200, useNativeDriver: NATIVE_DRIVER })
        : theme.reducedMotion
          ? Animated.timing(away, { toValue: 0, duration: theme.motion.duration.base, useNativeDriver: NATIVE_DRIVER })
          : Animated.spring(away, { toValue: 0, ...theme.motion.spring.companion, useNativeDriver: NATIVE_DRIVER });
    anim.start();
    const id = phase === "flying" ? setTimeout(() => setPhase("back"), AWAY_MS) : undefined;
    return () => {
      if (id) clearTimeout(id);
      anim.stop();
    };
  }, [phase, away, theme.reducedMotion, theme.motion]);

  const translateY = theme.reducedMotion ? 0 : away.interpolate({ inputRange: [0, 1], outputRange: [0, -220] });
  const translateX = theme.reducedMotion ? 0 : away.interpolate({ inputRange: [0, 1], outputRange: [0, -120] });
  const opacity = away.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 0.6, 0] });

  return (
    <View style={{ gap: theme.space[4] }}>
      <View>
        <ScenePlaceholder caption={phase === "flying" ? t("onboarding.introFlight.flying", { name }) : phase === "back" ? t("onboarding.introFlight.back", { name }) : name} />
        <Animated.View pointerEvents="none" style={[styles.dove, { opacity, transform: [{ translateX }, { translateY }] }]}>
          <Image source={phase === "ready" ? DOVE_READY : DOVE_IDLE} style={styles.image} contentFit="contain" accessible={false} />
        </Animated.View>
      </View>

      {phase === "ready" ? (
        <Button testID="intro-flight-fly" icon="paper-plane" label={t("onboarding.introFlight.fly", { name })} onPress={() => setPhase("flying")} />
      ) : null}

      {phase === "back" ? (
        <>
          <Card tone="bg.success">
            <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
              <View style={[styles.keepsake, { backgroundColor: theme.colors["bg.surface"], borderRadius: theme.radius.md }]}>
                <Ionicons name="leaf" size={30} color={theme.colors["fill.brand"]} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headline">{t("onboarding.introFlight.keepsakeTitle")}</Text>
                <Text variant="footnote" color="text.secondary">
                  {t("onboarding.introFlight.keepsakeBody")}
                </Text>
              </View>
            </View>
          </Card>
          <Button testID="intro-flight-done" label={doneLabel} onPress={onDone} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dove: {
    position: "absolute",
    right: 24,
    bottom: 30,
  },
  image: {
    width: 150,
    height: 150,
  },
  keepsake: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
});
