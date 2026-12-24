/**
 * The companion (companion contract §9 step 4). Screens never touch Rive: they
 * send app events (useCompanionEvents), and this view shows the result.
 *
 * Two renderers, one contract:
 * - the Rive dove (dove.riv), registered with registerCompanionRenderer() and
 *   loaded lazily inside an error boundary, because @rive-app/react-native
 *   creates native objects at import (see ./renderer);
 * - the founder-approved stills (assets/rive/fallback) with a light Animated
 *   layer, so every reaction still reads: a hop, a tilt, the take-off and the
 *   landing. They show while Rive loads, on web, in builds without the native
 *   module, and after any Rive error.
 * With reduced motion, moves become short fades (contract §3.6 rule 5).
 */
import { Image } from "expo-image";
import React, { Component, Suspense, createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { artStageForGrowth, companionArtFor, POSE_FOR_STATE, POSE_FOR_TRIGGER } from "@/lib/companion/companionArt";
import { companionPersistentState } from "@/lib/companion/companionMachine";
import type { CompanionInputTrigger, CompanionPersistentState } from "@/lib/contracts/companion";

import { ILLUSTRATIONS } from "./illustrations";
import { companionStore, sendCompanionEvent } from "./companionStore";
import { useCompanionValues } from "./hooks";
import { markCompanionRendererFailed, useCompanionRenderer } from "./renderer";

type Move =
  | { kind: "hop"; times: number }
  | { kind: "tilt" }
  | { kind: "rise" }
  | { kind: "stretch" }
  | { kind: "leave" }
  | { kind: "land" };

const MOVES: Readonly<Record<CompanionInputTrigger, Move>> = {
  cheer: { kind: "hop", times: 1 },
  celebrate: { kind: "hop", times: 2 },
  grow: { kind: "hop", times: 1 },
  greet: { kind: "tilt" },
  encourage: { kind: "tilt" },
  lookAround: { kind: "tilt" },
  arrive: { kind: "rise" },
  wake: { kind: "stretch" },
  takeOff: { kind: "leave" },
  returnHome: { kind: "land" },
};

export interface CompanionViewProps {
  /** The view is a square of this size, in points (the dove's feet sit at 85% of it). */
  size: number;
  style?: StyleProp<ViewStyle>;
  /** The name for the tap's accessibility label. */
  name?: string | null;
  testID?: string;
}

/**
 * The stills with a light Animated layer: what every build draws until the Rive
 * renderer is registered and loaded, and whenever it fails. It plays each
 * command and reports the output triggers, as the Rive file does.
 */
export function CompanionStill({ size }: { size: number }) {
  const values = useCompanionValues();
  const target = companionPersistentState(values);
  // What is drawn: during a take-off the dove keeps its pose until it has left.
  const [shown, setShown] = useState<CompanionPersistentState>(target);
  /** The reaction playing, if any: its key pose replaces the state's still until it ends. */
  const [reaction, setReaction] = useState<CompanionInputTrigger | null>(null);
  const leaving = useRef(false);
  /** True while a move runs: the visibility effect below must not stop it with setValue. */
  const animating = useRef(false);
  const [x] = useState(() => new Animated.Value(0));
  const [y] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));
  const [rotate] = useState(() => new Animated.Value(0));
  const [opacity] = useState(() => new Animated.Value(target === "away" ? 0 : 1));

  useEffect(() => {
    if (!leaving.current) setShown(target);
  }, [target]);

  useEffect(() => {
    let current: Animated.CompositeAnimation | null = null;
    let generation = 0;
    const unsubscribe = companionStore.onCommand(({ values: next, fire }) => {
      if (!fire) return;
      // A new reaction replaces the one playing (Rive's priority rules already chose it).
      generation += 1;
      const mine = generation;
      current?.stop();
      current = null;
      leaving.current = false;
      x.setValue(0);
      y.setValue(0);
      scale.setValue(1);
      rotate.setValue(0);
      const quiet = next.reducedMotion;
      const move = MOVES[fire];
      animating.current = true;
      setReaction(fire);
      const finish = (after?: () => void) => (result?: { finished: boolean }) => {
        if (mine !== generation || (result && !result.finished)) return; // replaced by a newer move
        after?.();
        animating.current = false;
        setReaction(null);
        if (fire === "arrive") companionStore.emitOutput("arrivalDone");
        companionStore.emitOutput("reactionDone");
      };
      const run = (anim: Animated.CompositeAnimation, after?: () => void) => {
        current = anim;
        anim.start(finish(after));
      };
      const timing = (v: Animated.Value, toValue: number, duration: number, easing = Easing.out(Easing.quad)) =>
        Animated.timing(v, {
          toValue,
          duration,
          easing,
          useNativeDriver: true,
        });

      if (move.kind === "leave") {
        leaving.current = true;
        opacity.setValue(1);
        const out = quiet
          ? timing(opacity, 0, 300)
          : Animated.parallel([
              timing(x, size * 1.4, 900, Easing.in(Easing.quad)),
              timing(y, -size * 0.9, 900, Easing.in(Easing.quad)),
              timing(scale, 0.6, 900),
              Animated.sequence([Animated.delay(500), timing(opacity, 0, 400)]),
            ]);
        run(out, () => {
          leaving.current = false;
          setShown(companionPersistentState(companionStore.getState().machine.values));
          x.setValue(0);
          y.setValue(0);
          scale.setValue(1);
        });
        return;
      }
      if (move.kind === "land") {
        setShown(companionPersistentState(next));
        opacity.setValue(0);
        if (quiet) {
          run(timing(opacity, 1, 300));
          return;
        }
        x.setValue(-size * 1.2);
        y.setValue(-size * 0.7);
        scale.setValue(0.7);
        run(
          Animated.parallel([
            timing(x, 0, 1100, Easing.out(Easing.cubic)),
            timing(y, 0, 1100, Easing.out(Easing.cubic)),
            timing(scale, 1, 1100),
            timing(opacity, 1, 300),
          ]),
        );
        return;
      }
      opacity.setValue(1);
      if (quiet) {
        // COMPANION_REDUCED_MOTION_HOLD_MS: a held pose, then back.
        run(Animated.delay(800));
        return;
      }
      switch (move.kind) {
        case "hop": {
          const hop = () =>
            Animated.sequence([
              timing(y, -size * 0.08, 160),
              Animated.spring(y, {
                toValue: 0,
                friction: 4,
                tension: 120,
                useNativeDriver: true,
              }),
            ]);
          run(Animated.sequence(Array.from({ length: move.times }, hop)));
          break;
        }
        case "tilt":
          run(Animated.sequence([timing(rotate, -1, 220), timing(rotate, 0.6, 260), timing(rotate, 0, 220)]));
          break;
        case "rise":
          y.setValue(size * 0.6);
          opacity.setValue(0);
          run(Animated.parallel([timing(y, 0, 700, Easing.out(Easing.back(1.4))), timing(opacity, 1, 250)]));
          break;
        case "stretch":
          run(Animated.sequence([timing(scale, 1.06, 300), timing(scale, 1, 300)]));
          break;
      }
    });
    return () => {
      unsubscribe();
      current?.stop();
    };
  }, [opacity, rotate, scale, size, x, y]);

  // Show or hide the dove when its pose changes with no move (for example Home opens while it's away).
  useEffect(() => {
    if (animating.current) return;
    opacity.setValue(shown === "away" ? 0 : 1);
  }, [shown, opacity]);

  // The founder's stills (G3.5): the state's pose, or the reaction's key pose while it plays.
  const posed = reaction ? POSE_FOR_TRIGGER[reaction] : POSE_FOR_STATE[shown];
  const still =
    shown === "away" && !reaction
      ? null
      : posed
        ? ILLUSTRATIONS[companionArtFor({ ...posed, stage: artStageForGrowth(values.growthStage) }).id]
        : null;
  const turn = rotate.interpolate({
    inputRange: [-1, 1],
    outputRange: ["-8deg", "8deg"],
  });

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          opacity,
          transform: [{ translateX: x }, { translateY: y }, { scale }, { rotate: turn }],
        },
      ]}
    >
      {still !== null ? (
        <Image source={still} style={StyleSheet.absoluteFill} contentFit="contain" contentPosition="bottom" />
      ) : null}
    </Animated.View>
  );
}

/** Shows `fallback` when the renderer throws (no native module, a bad file), and reports it once. */
class RendererBoundary extends Component<
  { fallback: ReactNode; onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function CompanionView({ size, style, name, testID }: CompanionViewProps) {
  const { t } = useTranslation();
  const values = useCompanionValues();
  const away = companionPersistentState(values) === "away";
  const Renderer = useCompanionRenderer();
  const still = <CompanionStill size={size} />;

  return (
    <Pressable
      testID={testID}
      onPress={() => sendCompanionEvent("companion_tapped", undefined)}
      disabled={away}
      accessibilityRole="button"
      accessibilityLabel={name ? t("companion.a11y.dove", { name }) : t("companion.a11y.doveUnnamed")}
      accessibilityHint={t("companion.a11y.tapHint")}
      accessibilityElementsHidden={away}
      style={[{ width: size, height: size }, style]}
    >
      {Renderer ? (
        <RendererBoundary fallback={still} onError={markCompanionRendererFailed}>
          <Suspense fallback={still}>
            {/* The lazy component comes from the registry (module state), not from this render. */}
            {createElement(Renderer, { size })}
          </Suspense>
        </RendererBoundary>
      ) : (
        still
      )}
    </Pressable>
  );
}
