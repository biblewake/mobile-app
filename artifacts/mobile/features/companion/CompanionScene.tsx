/**
 * The living scene at the top of Home (design direction v2 §4.1): the Ark deck
 * plates, the time-of-day light, the temporary nest, the dove on the rail, the
 * narrator caption and the flight chip. Home renders it as
 * `<CompanionScene testID="home-scene" height={…} />` and nothing else.
 *
 * The plates share one 1440 × 3120 canvas. They are scaled to the slot's width
 * and anchored so the rail sits near the bottom of the slot (horizon at about
 * half the height, agreed with A0 and A5). With Reduce Motion the flattened
 * fallback plate is drawn instead of the layers.
 */
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { companionPersistentState, msUntilNextBand, timeOfDayForHour } from "@/lib/companion/companionMachine";

import { refreshHomeState, sendCompanionEvent, syncHomeCompanion } from "./companionStore";
import { CompanionView } from "./CompanionView";
import { FlightChip } from "./FlightChip";
import { Scene } from "./Scene";
import { useCompanionValues, useFlight } from "./hooks";

export interface CompanionSceneProps {
  /** The slot's height in points; Home passes useHomeSceneHeight(). */
  height?: number;
  /** The companion's name for captions and labels; null shows the default ("your dove"). */
  name?: string | null;
  /**
   * "home" (default): loads the server's Home state on focus and shows the caption
   * and the flight chip. "onboarding": the scene and the dove only; the step owns
   * its text and buttons and sends its own events.
   */
  variant?: "home" | "onboarding";
  /** Called once the dove is on screen, ready to play events (onboarding sends its first one then). */
  onReady?: () => void;
  testID?: string;
}

/** The dove's square, relative to the perch width (the standing art is about 0.63 wide per 1 high). */
const DOVE_SQUARE = 1.6;

export function CompanionScene({ height = 300, name = null, variant = "home", onReady, testID }: CompanionSceneProps) {
  const isHome = variant === "home";
  const theme = useTheme();
  const { t } = useTranslation();
  const values = useCompanionValues();
  const { chip } = useFlight();
  // The slot's measured width. Until a layout arrives (and on web it may never
  // arrive for a tab that mounts hidden), draw at the width the slot will have:
  // the window less the screen padding on both sides. The scene never waits on
  // a layout event to show the Ark and the dove.
  const [measuredWidth, setWidth] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const width = measuredWidth > 0 ? measuredWidth : Math.max(0, windowWidth - 2 * theme.layout.screenPadding);
  const displayName = name || t("companion.defaultName");

  // Home on screen: load the server's Home state, tell the dove what it's doing.
  useFocusEffect(
    useCallback(() => {
      if (isHome) void refreshHomeState();
    }, [isHome]),
  );

  // Re-light the scene when a time-of-day band starts while Home is on screen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          sendCompanionEvent("time_of_day_changed", {
            timeOfDay: timeOfDayForHour(new Date().getHours()),
          });
          schedule();
        },
        msUntilNextBand(new Date()) + 1000,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    sendCompanionEvent("reduced_motion_changed", {
      reducedMotion: theme.reducedMotion,
    });
  }, [theme.reducedMotion]);

  // The flight came back (or a new chip state) while Home is on screen: land, or update the pose.
  const chipKind = chip?.kind;
  useEffect(() => {
    if (isHome && chipKind) void syncHomeCompanion();
  }, [isHome, chipKind]);

  // The dove is on screen from the first frame; its listener is registered before this effect runs.
  const laidOut = width > 0;
  const readyRef = useRef(onReady);
  useEffect(() => {
    readyRef.current = onReady;
  });
  useEffect(() => {
    if (laidOut) readyRef.current?.();
  }, [laidOut]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const state = companionPersistentState(values);
  const caption = t(`companion.caption.${captionKey(state, chip?.kind)}` as const, { name: displayName });

  return (
    <Scene
      testID={testID}
      chapter="ark"
      timeOfDay={values.timeOfDay}
      height={height}
      widthHint={width}
      onLayout={onLayout}
      style={[
        styles.scene,
        {
          borderRadius: theme.radius.xl,
          borderColor: theme.colors["border.subtle"],
          backgroundColor: theme.colors["bg.info"],
        },
      ]}
      // The perch allows the dove's standing width; its square is taller, for the open-wing poses.
      perch={(perchWidth) => <CompanionView testID="companion-dove" name={name} size={perchWidth * DOVE_SQUARE} />}
    >
      {isHome ? (
        <>
          <View style={[styles.caption, { padding: theme.space[3] }]} pointerEvents="none">
            <View
              style={{
                backgroundColor: theme.colors["bg.surface"],
                borderRadius: theme.radius.pill,
                paddingHorizontal: theme.space[3],
                paddingVertical: theme.space[1],
                alignSelf: "flex-start",
              }}
            >
              <Text variant="callout" numberOfLines={2}>
                {caption}
              </Text>
            </View>
          </View>
          <View style={[styles.chip, { padding: theme.space[3] }]}>
            <FlightChip name={displayName} />
          </View>
        </>
      ) : null}
    </Scene>
  );
}

/** The narrator's line for what the dove is doing (third person; it never talks). */
type CaptionKey = "resting" | "sleepy" | "asleep" | "ready" | "away" | "back";
function captionKey(state: ReturnType<typeof companionPersistentState>, chip: string | undefined): CaptionKey {
  if (chip === "back") return "back";
  if (state === "away") return "away";
  if (state === "ready") return "ready";
  if (state === "sleeping") return "asleep";
  if (state === "sleepy") return "sleepy";
  return "resting";
}

const styles = StyleSheet.create({
  scene: { overflow: "hidden", borderWidth: 2 },
  caption: { position: "absolute", top: 0, left: 0, right: 0 },
  chip: { position: "absolute", bottom: 0, left: 0 },
});
