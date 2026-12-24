/**
 * A chapter's scene as static layers (G3.5): `<Scene chapter timeOfDay height />`.
 *
 * Layers, back to front: the chapter's backdrop (cover, cropped from the top so the
 * deck or ground stays in view), the sky symbols for the time of day, the
 * time-of-day tint (tokens `sceneTints`), the chapter's props (the nest on the
 * Ark), then whatever `perch` draws (the dove), standing on the chapter's perch.
 * An animated scene can replace this behind the same props.
 */
import { Image } from "expo-image";
import React, { useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";

import type { CompanionTimeOfDay } from "@/lib/contracts/companion";
import { sceneTints } from "@/lib/contracts/tokens";
import { WOODLAND_BRANCH, placeWoodland, sceneArtFor, type IllustrationId, type SceneChapter } from "@/lib/companion/companionArt";

import { ILLUSTRATIONS, ILLUSTRATION_SIZE } from "./illustrations";

interface Placement {
  /** Centre x, as a share of the backdrop's width. */
  x: number;
  /** Bottom y, as a share of the backdrop's height. */
  y: number;
  /** Width, as a share of the backdrop's width. */
  w: number;
}

interface ChapterLayout {
  perch: Placement;
  props: Readonly<Record<IllustrationId, Placement>>;
  /** Which part of a wide backdrop a narrow slot keeps: 0 = left edge, 0.5 = centre, 1 = right edge. */
  anchorX: number;
}

/** Where things sit on each backdrop (measured on the exported art). */
const LAYOUT: Readonly<Record<Exclude<SceneChapter, "woodland">, ChapterLayout>> = {
  // The bow of the Ark: the dove on the deck, the nest on the starboard rail shelf (as in "ark with nest").
  ark: { perch: { x: 0.6, y: 0.93, w: 0.16 }, props: { nest: { x: 0.885, y: 0.71, w: 0.13 } }, anchorX: 0.85 },
  first_shore: { perch: { x: 0.62, y: 0.92, w: 0.16 }, props: {}, anchorX: 0.6 },
  olive_grove: {
    perch: { x: 0.62, y: 0.95, w: 0.16 },
    props: { "olive-tree-no-nest": { x: 0.32, y: 0.98, w: 0.6 } },
    anchorX: 0.5,
  },
};

/** Where each sky symbol sits (shares of the backdrop), between the backdrop's own clouds. */
const SKY_PLACES: Readonly<Record<IllustrationId, Placement>> = {
  "morning-sun": { x: 0.56, y: 0.2, w: 0.07 },
  "bright-sun": { x: 0.56, y: 0.2, w: 0.09 },
  "evening-sun": { x: 0.56, y: 0.22, w: 0.07 },
  moon: { x: 0.56, y: 0.2, w: 0.06 },
  star: { x: 0.36, y: 0.1, w: 0.035 },
  "cloud-strip": { x: 0.3, y: 0.3, w: 0.2 },
  "cloud-bigger": { x: 0.33, y: 0.3, w: 0.12 },
};
const SKY_DEFAULT: Placement = { x: 0.56, y: 0.2, w: 0.07 };

export interface SceneProps {
  chapter: SceneChapter;
  timeOfDay: CompanionTimeOfDay;
  height: number;
  /** Draw the chapter's props (the nest). Default true. */
  showProps?: boolean;
  /** Draws at the perch, given the width share the perch allows (points); bottom = the perch. */
  perch?: (width: number) => ReactNode;
  /** Overlays above everything (captions, chips), positioned by the caller. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  onLayout?: (e: LayoutChangeEvent) => void;
  /** The width to draw at until a layout arrives (a hidden web tab may never lay out). */
  widthHint?: number;
}

export function Scene({
  chapter,
  timeOfDay,
  height,
  showProps = true,
  perch,
  children,
  style,
  testID,
  onLayout,
  widthHint = 0,
}: SceneProps) {
  const [measured, setWidth] = useState(0);
  const width = measured > 0 ? measured : widthHint;
  const art = sceneArtFor(chapter, timeOfDay);
  const woodland = chapter === "woodland";
  const layout: ChapterLayout = woodland
    ? { perch: { x: 0.5, y: WOODLAND_BRANCH[timeOfDay], w: 0.24 }, props: {}, anchorX: 0.5 }
    : LAYOUT[chapter];
  const backdrop = ILLUSTRATION_SIZE[art.backdrop];
  // Cover the slot; when the slot is wider than the art, crop the sky, not the deck.
  const s = width > 0 ? Math.max(width / backdrop.width, height / backdrop.height) : 0;
  // The woodland keeps its branch in the slot, four fifths of the way down.
  const forest = woodland && width > 0 ? placeWoodland({ width, height }, height * 0.8, timeOfDay) : null;
  const drawnW = forest?.size ?? backdrop.width * s;
  const drawnH = forest?.size ?? backdrop.height * s;
  const offsetX = forest?.left ?? (width - drawnW) * layout.anchorX;
  const offsetY = forest?.top ?? height - drawnH;
  const at = (p: Placement, id?: IllustrationId) => {
    const w = p.w * drawnW;
    const size = id ? ILLUSTRATION_SIZE[id] : null;
    const h = size ? (w * size.height) / size.width : w;
    return {
      position: "absolute" as const,
      width: w,
      height: h,
      left: offsetX + p.x * drawnW - w / 2,
      top: offsetY + p.y * drawnH - h,
    };
  };
  const tint = woodland ? { color: "transparent", opacity: 0 } : sceneTints[timeOfDay];
  // The dove's width: its share of the backdrop, but never more than a quarter of the slot.
  const perchWidth = Math.min(layout.perch.w * drawnW, width * 0.25);
  /** Room around the perch for wider poses (open wings) and the take-off. */
  const perchBox = perchWidth * 4;

  return (
    <View
      testID={testID}
      style={[styles.scene, { height }, style]}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
        onLayout?.(e);
      }}
    >
      {width > 0 ? (
        <>
          <Image
            source={ILLUSTRATIONS[art.backdrop]}
            style={{ position: "absolute", left: offsetX, top: offsetY, width: drawnW, height: drawnH }}
            contentFit="cover"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          {art.sky.map((id) => (
            <Image
              key={id}
              source={ILLUSTRATIONS[id]}
              style={at(SKY_PLACES[id] ?? SKY_DEFAULT, id)}
              contentFit="contain"
            />
          ))}
          {tint.opacity > 0 ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: tint.color, opacity: tint.opacity }]}
            />
          ) : null}
          {showProps
            ? art.props.map((id) =>
                layout.props[id] ? (
                  <Image key={id} source={ILLUSTRATIONS[id]} style={at(layout.props[id], id)} contentFit="contain" />
                ) : null,
              )
            : null}
          {perch ? (
            // A box centred on the perch, its bottom on the perch line: the dove stands there.
            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                left: offsetX + layout.perch.x * drawnW - perchBox / 2,
                top: offsetY + layout.perch.y * drawnH - perchBox,
                width: perchBox,
                height: perchBox,
                alignItems: "center",
                justifyContent: "flex-end",
              }}
            >
              {perch(perchWidth)}
            </View>
          ) : null}
        </>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { overflow: "hidden" },
});
