/**
 * P14.01: a voluntary promise. Holding fills the screen with blue from below; letting go early takes
 * it back. The fingerprint is a picture: nothing is read or saved. A plain button does the same.
 */
import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";

import { Text } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { Haptics } from "@/lib/haptics";

import { Heading } from "./intro/IntroChapter";
import { IntroFrame, TINT } from "./intro/IntroFrame";

const HOLD_MS = 1600;
const BLUE = "#147DB7";

export function CommitStep({ progress, onBack, onDone }: { progress: number | null; onBack?: () => void; onDone: (skipped: boolean) => void }) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const [fill] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);
  const finished = useRef(false);

  const done = () => {
    if (finished.current) return;
    finished.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onDone(false);
  };
  const press = () => {
    if (finished.current) return;
    setHolding(true);
    // Height can't use the native driver; it is one view for a second and a half.
    Animated.timing(fill, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false }).start(({ finished: full }) => { if (full) done(); });
  };
  const release = () => {
    setHolding(false);
    if (!finished.current) Animated.timing(fill, { toValue: 0, duration: 220, useNativeDriver: false }).start();
  };

  return (
    <View style={{ flex: 1 }}>
      <IntroFrame testID="onboarding-commit" progress={progress} onBack={holding ? undefined : onBack} center
        action={{ label: t("onboardingAccount.commit.tap"), onPress: done }}
        secondary={{ label: t("onboardingAccount.commit.skip"), onPress: () => onDone(true) }}>
        <Heading text={t("onboardingAccount.commit.title")} center />
        <Text variant="button" align="center">{t("onboardingAccount.commit.body")}</Text>
        <View style={{ height: 300 }} />
      </IntroFrame>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: "flex-end" }]}>
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: BLUE, height: fill.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }} />
        <View pointerEvents="box-none" style={{ alignItems: "center", marginBottom: 168 }}>
          <View pointerEvents="none"><Art name={holding ? "M12-triumph" : "M03-wave"} height={132} /></View>
          <Pressable testID="onboarding-hold" accessible={false} onPressIn={press} onPressOut={release}
            style={{ width: 132, height: 112, borderRadius: 26, borderWidth: 1.5, alignItems: "center", justifyContent: "center", borderColor: holding ? "#8FC7E8" : "#B9DDF1", backgroundColor: holding ? BLUE : TINT.sky }}>
            <Ionicons name="finger-print" size={60} color={holding ? TINT.white : BLUE} />
          </Pressable>
          <Text variant="headline" align="center" color={holding ? "text.onBrand" : "text.link"} style={{ marginTop: 10 }} accessibilityElementsHidden importantForAccessibility="no">
            {t(holding ? "onboardingAccount.commit.holding" : "onboardingAccount.commit.hold")}
          </Text>
        </View>
      </View>
    </View>
  );
}
