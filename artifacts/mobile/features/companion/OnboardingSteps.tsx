/**
 * The companion's onboarding steps (design direction v2 §4.2, navigation 1.2.0).
 * A5 owns the routes in app/onboarding/** and renders these:
 *
 *   <MeetCompanionStep onDone={…} />   meet-companion: the scene only. The dove
 *     arrives on the rail; onDone fires at arrivalDone (or the 4 s output timeout).
 *     A5 adds the caption and the button around it.
 *   <IntroFlightStep onDone={…} />     intro-flight: full screen, its own beats and
 *     buttons, no footer from A5. onDone fires on the keepsake card's "Done".
 *
 * The intro's outcome is fixed (flight contract §7), so the beats play from the
 * fixture while the start and the claim settle in the background, offline
 * included; only the milestone celebration waits for settlement (rule 6).
 */
import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, View, useWindowDimensions } from "react-native";

import { Button, Card, Screen, Text, useTheme } from "@/components/ui";
import type { ActivitySessionId } from "@/lib/contracts/ids";
import { introAwayMs, nextIntroBeat, type IntroBeat, type IntroEvent } from "@/lib/flight/introFlight";

import { sendCompanionEvent, settleIntroFlightInBackground, waitForCompanionOutput } from "./companionStore";
import { CompanionScene } from "./CompanionScene";

/** The onboarding scene's height: 45% of the window, clamped like Home's slot. */
function useOnboardingSceneHeight(): number {
  const { height } = useWindowDimensions();
  return Math.round(Math.min(420, Math.max(260, height * 0.45)));
}

export interface MeetCompanionStepProps {
  /** The dove has arrived (or 4 s passed): A5 enables the step's button. */
  onDone: () => void;
  /** The scene's height; defaults to 45% of the window. */
  height?: number;
  testID?: string;
}

export function MeetCompanionStep({ onDone, height, testID }: MeetCompanionStepProps) {
  const fallbackHeight = useOnboardingSceneHeight();
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const started = useRef(false);

  const onReady = useCallback(() => {
    if (started.current) return;
    started.current = true;
    sendCompanionEvent("companion_meet_shown", undefined);
    void waitForCompanionOutput("arrivalDone").then(() => done.current());
  }, []);

  return <CompanionScene variant="onboarding" height={height ?? fallbackHeight} onReady={onReady} testID={testID} />;
}

export interface IntroFlightStepProps {
  /** "Done" on the keepsake card: A5 moves to the next onboarding step. */
  onDone: () => void;
  /** The companion's name (from the name step); null shows the default. */
  name?: string | null;
  testID?: string;
}

export function IntroFlightStep({ onDone, name = null, testID }: IntroFlightStepProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const sceneHeight = useOnboardingSceneHeight();
  const displayName = name || t("companion.defaultName");
  const [beat, dispatch] = useReducer((b: IntroBeat, e: IntroEvent) => nextIntroBeat(b, e), "ready");
  const [celebrate, setCelebrate] = useState<ActivitySessionId | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const fly = () => {
    if (beat !== "ready") return;
    dispatch({ type: "fly" });
    // The fixed outcome plays now; the server catches up in the background.
    void settleIntroFlightInBackground().then((r) => {
      if (mounted.current && r.celebrate) setCelebrate(r.celebrate);
    });
    sendCompanionEvent("adventure_started", undefined);
    void waitForCompanionOutput("reactionDone").then(() => mounted.current && dispatch({ type: "tookOff" }));
  };

  // Away: a short beat out of frame, never a countdown (invariant 7), then the landing.
  useEffect(() => {
    if (beat !== "away") return;
    const timer = setTimeout(() => {
      dispatch({ type: "awayElapsed" });
      sendCompanionEvent("adventure_returned", undefined);
      void waitForCompanionOutput("reactionDone").then(() => mounted.current && dispatch({ type: "landed" }));
    }, introAwayMs(theme.reducedMotion));
    return () => clearTimeout(timer);
  }, [beat, theme.reducedMotion]);

  // The milestone celebration plays at the keepsake, and only once the claim has settled.
  const celebrated = useRef(false);
  useEffect(() => {
    if (beat !== "keepsake" || !celebrate || celebrated.current) return;
    celebrated.current = true;
    sendCompanionEvent("activity_settled_milestone", { activitySessionId: celebrate, milestone: true });
  }, [beat, celebrate]);

  useEffect(() => {
    if (beat === "done") onDone();
  }, [beat, onDone]);

  const line =
    beat === "ready"
      ? t("companion.intro.lead", { name: displayName })
      : beat === "takingOff" || beat === "away"
        ? t("companion.intro.away", { name: displayName })
        : beat === "landing"
          ? t("companion.intro.landing", { name: displayName })
          : null;

  return (
    <Screen
      title={t("companion.intro.title")}
      scroll={false}
      testID={testID}
      footer={
        beat === "ready" ? (
          <Button label={t("companion.intro.fly", { name: displayName })} icon="paper-plane" onPress={fly} testID="intro-fly" />
        ) : beat === "keepsake" || beat === "done" ? (
          <Button label={t("companion.intro.done")} onPress={() => dispatch({ type: "done" })} testID="intro-done" />
        ) : null
      }
    >
      <CompanionScene variant="onboarding" height={sceneHeight} name={displayName} testID="intro-scene" />
      {line !== null ? (
        <Text variant="body" align="center" accessibilityLiveRegion="polite">
          {line}
        </Text>
      ) : (
        <KeepsakeCard name={displayName} />
      )}
      <View style={{ height: theme.space[2] }} />
    </Screen>
  );
}

/** The intro's keepsake (keepsake.feather), revealed with a soft scale-and-fade (§4.8). */
function KeepsakeCard({ name }: { name: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [reveal] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(reveal, {
      toValue: 1,
      duration: theme.reducedMotion ? 200 : 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reveal, theme.reducedMotion]);
  const scale = theme.reducedMotion ? 1 : reveal.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });

  return (
    <Animated.View style={{ opacity: reveal, transform: [{ scale }] }} accessibilityLiveRegion="polite">
      <Card testID="intro-keepsake">
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
          {/* icon.keepsake.feather is placeholder art not bundled yet: its fallback colour with an icon. */}
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors["bg.sunken"],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name="feather" size={28} color={theme.colors["fill.milestone"]} />
          </View>
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <Text variant="headline">{t("companion.intro.keepsakeTitle", { name })}</Text>
            <Text variant="callout">{t("companion.intro.keepsakeBody")}</Text>
            <Text variant="footnote" color="text.success">
              {t("companion.intro.added")}
            </Text>
          </View>
        </View>
      </Card>
    </Animated.View>
  );
}
