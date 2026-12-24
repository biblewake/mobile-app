/**
 * One celebration for every milestone (D-040, Figma "Celebrations V3").
 *
 * The screen passes the confirmed event and its words; art, colours, sound and haptics come from
 * lib/celebration. Final artwork, motion or sound files are added there and in the art registry,
 * never here.
 *
 * Guarantees:
 * - The result and its button are on screen from the first frame. Tapping it never waits for motion.
 * - `onComplete` fires exactly once, whatever happens to the motion, sound or haptics.
 * - Reduced motion shows the settled result. While an alarm is up there is no motion and no cue.
 */
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, NATIVE_DRIVER, Text, useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { useAlarmSession } from "@/features/shell/alarmSession";
import {
  CELEBRATIONS,
  THEME_COLORS,
  checkMarks,
  firstBeat,
  stageInk,
  type CelebrationEvent,
  type CelebrationTheme,
} from "@/lib/celebration/celebration";

import { playCues } from "./cues";

export interface CelebrationStat {
  value: string;
  label: string;
}

export interface CelebrationProps {
  /** A confirmed server result. Pending results are shown by the caller, never here. */
  event: CelebrationEvent;
  /** Colours for this one use, when the milestone's own don't fit (a first session today, a repeat). */
  theme?: CelebrationTheme;
  /** Ticks under the number: confirmed steps out of all of them. `label` is read instead ("3 of 3 done"). */
  checks?: { done: number; total: number; label: string };
  /** The big line on the stage: "Mastered!". Already translated, like every text here. */
  headline: string;
  /** Under the headline on the stage: the verse, or what the number counts. */
  caption?: string;
  /** The title and line on the panel. */
  title?: string;
  body?: string;
  /** Confirmed facts, including anything else earned at the same moment. */
  stats?: readonly CelebrationStat[];
  children?: ReactNode;
  actionLabel: string;
  onComplete: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  testID?: string;
}

export function Celebration({ event, theme: stageTheme, checks, headline, caption, title, body, stats = [], children, actionLabel, onComplete, secondaryLabel, onSecondary, testID }: CelebrationProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const alarmActive = useAlarmSession().flow !== "none";
  const spec = CELEBRATIONS[event.milestone];
  const stage = stageTheme ?? spec.theme;
  const still = firstBeat({ reducedMotion: theme.reducedMotion, alarmActive }) === "settled";
  const progress = useRef(new Animated.Value(still ? 1 : 0)).current;
  const [landed, setLanded] = useState(still || event.previousValue === undefined);
  const done = useRef(false);

  useEffect(() => {
    if (still) {
      progress.setValue(1);
      setLanded(true);
      return;
    }
    // One clock for everything: the art lands, the number changes and the cues hit together.
    const motion = Animated.timing(progress, { toValue: 1, duration: spec.impactMs, easing: Easing.out(Easing.back(1.6)), useNativeDriver: NATIVE_DRIVER });
    motion.start();
    const land = setTimeout(() => setLanded(true), spec.impactMs);
    return () => {
      motion.stop();
      clearTimeout(land);
    };
  }, [still, spec.impactMs, progress, event.eventId]);

  useEffect(() => {
    if (alarmActive) return;
    return playCues({ haptic: spec.haptic, sound: spec.sound, impactMs: still ? 0 : spec.impactMs });
    // Once per event: a re-render or a settings change never replays the cue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.eventId]);

  const complete = () => {
    if (done.current) return;
    done.current = true;
    onComplete();
  };

  const ink = stageInk(stage) === "light" ? "#FFFFFF" : theme.colors["text.primary"];
  const glow = stageInk(stage) === "light" ? "rgba(255,255,255,0.13)" : "rgba(255,255,255,0.55)";
  const number = landed ? event.value : (event.previousValue ?? event.value);
  const marks = checks ? checkMarks(checks.done, checks.total) : [];
  const panel = !!(title || body || stats.length || children);

  return (
    <View testID={testID} style={{ flex: 1, backgroundColor: panel ? theme.colors["bg.canvas"] : THEME_COLORS[stage][1] }}>
      <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1 }}>
        <LinearGradient colors={THEME_COLORS[stage]} style={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingTop: insets.top + 24, paddingBottom: panel ? 56 : 24, paddingHorizontal: theme.layout.screenPadding }}>
          <View style={{ width: 300, height: 280, alignItems: "center", justifyContent: "center" }}>
            <View style={{ position: "absolute", width: 280, height: 280, borderRadius: 140, backgroundColor: glow }} />
            <Animated.View style={{ transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
              <Art name={spec.art} height={210} />
            </Animated.View>
          </View>
          {number ? (
            <Text variant="display.celebrate" align="center" style={{ color: ink }} accessibilityLabel={event.value}>{number}</Text>
          ) : null}
          <Text variant="display.headline" align="center" accessibilityRole="header" style={{ color: ink }}>{headline}</Text>
          {caption ? <Text variant="headline" align="center" style={{ color: ink, marginTop: 6 }}>{caption}</Text> : null}
          {checks && marks.length ? (
            <View accessible accessibilityLabel={checks.label} testID={testID ? `${testID}-checks` : undefined}
              style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginTop: 14 }}>
              {marks.map((ticked, i) => (
                <View key={i} style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: ink, backgroundColor: ticked ? ink : "transparent" }}>
                  {ticked ? <Ionicons name="checkmark" size={22} color={THEME_COLORS[stage][1]} /> : null}
                </View>
              ))}
            </View>
          ) : null}
        </LinearGradient>
        {panel ? (
          <View style={{ marginTop: -32, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: theme.colors["bg.canvas"], paddingHorizontal: theme.layout.screenPadding, paddingTop: 22, paddingBottom: 12, gap: 12 }}>
            {title ? <Text variant="title.1" align="center">{title}</Text> : null}
            {body ? <Text align="center" color="text.secondary">{body}</Text> : null}
            {stats.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {stats.map((stat) => (
                  <View key={stat.label} accessible accessibilityLabel={`${stat.value} ${stat.label}`}
                    style={{ flexGrow: 1, flexBasis: 120, alignItems: "center", gap: 2, paddingVertical: 12, borderRadius: 16, borderTopWidth: 3, borderColor: THEME_COLORS[stage][0], backgroundColor: theme.colors["bg.surface"] }}>
                    <Text variant="title.1">{stat.value}</Text>
                    <Text variant="caption" color="text.secondary" align="center">{stat.label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {children}
          </View>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: theme.layout.screenPadding, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16), gap: 4 }}>
        <Button label={actionLabel} onPress={complete} fullWidth testID={testID ? `${testID}-continue` : undefined} />
        {secondaryLabel && onSecondary ? <Button variant="ghost" label={secondaryLabel} onPress={onSecondary} fullWidth /> : null}
      </View>
    </View>
  );
}
