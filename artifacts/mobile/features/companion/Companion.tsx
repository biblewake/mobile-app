/**
 * The companion as a static illustration (G3.5): `<Companion pose expression size />`.
 *
 * Screens say what the dove is doing (pose, expression, growth stage, accessory),
 * never which file to draw. Today this draws the founder's stills from the Figma
 * library; an animated or Rive version can replace it behind the same props, so
 * screens don't change. (The live dove that reacts to app events is CompanionView;
 * its stills come from here too.)
 *
 * The image is bottom-aligned in a box `size` points high: the dove's feet are on
 * the box's bottom edge, whatever the pose, so it stands on a deck or a line.
 */
import { Image } from "expo-image";
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import type { CompanionGrowthStage } from "@/lib/contracts/companion";
import {
  artStageForGrowth,
  companionArtFor,
  type CompanionAccessory,
  type CompanionArtStage,
  type CompanionExpression,
  type CompanionPose,
} from "@/lib/companion/companionArt";

import { stillFor } from "@/lib/art/artRegistry";

import { ILLUSTRATIONS, ILLUSTRATION_SIZE } from "./illustrations";

const V3_DOVE = stillFor("M01-neutral");

/**
 * Where an accessory sits on the front-facing standing art, as shares of the drawn
 * image (x: centre, y: top, w: width). Other poses don't show accessories until the
 * Rive rig with attachment points exists (Figma notes: "align to Rive attachment points").
 */
const ACCESSORY_PLACEMENT: Readonly<Record<CompanionAccessory, { x: number; y: number; w: number }>> = {
  scarf: { x: 0.5, y: 0.36, w: 0.62 },
  bandana: { x: 0.5, y: 0.34, w: 0.5 },
  "bow-tie": { x: 0.5, y: 0.36, w: 0.42 },
  "flower-crown": { x: 0.5, y: -0.02, w: 0.62 },
  "explorer-hat": { x: 0.5, y: -0.17, w: 0.74 },
};
const ACCESSORY_POSES: readonly CompanionPose[] = ["standing", "holdingBranch"];

export interface CompanionProps {
  pose?: CompanionPose;
  expression?: CompanionExpression;
  /** "fledgling" or "dove"; or pass `growthStage` (0 is the fledgling). */
  stage?: CompanionArtStage;
  growthStage?: CompanionGrowthStage;
  /** Height of the box in points; the width follows the drawing's aspect ratio. */
  size: number;
  accessory?: CompanionAccessory | null;
  /** Development gallery only: draw the older library pose itself. */
  libraryArt?: boolean;
  style?: StyleProp<ViewStyle>;
  /** The dove is decoration unless a label is given. */
  accessibilityLabel?: string;
  testID?: string;
}

export function Companion({
  pose,
  expression,
  stage,
  growthStage,
  size,
  accessory = null,
  libraryArt = false,
  style,
  accessibilityLabel,
  testID,
}: CompanionProps) {
  const art = companionArtFor({
    pose,
    expression,
    stage: stage ?? (growthStage !== undefined ? artStageForGrowth(growthStage) : "dove"),
  });
  // One bird everywhere (D-038): until its other poses are drawn, every pose is the V3 dove's.
  const id = libraryArt ? art.id : V3_DOVE;
  const intrinsic = ILLUSTRATION_SIZE[id];
  const width = Math.round((size * intrinsic.width) / intrinsic.height);
  const place =
    libraryArt && accessory && art.stage === "dove" && ACCESSORY_POSES.includes(art.pose) ? ACCESSORY_PLACEMENT[accessory] : null;
  const accessorySize = accessory ? ILLUSTRATION_SIZE[accessory] : null;

  return (
    <View
      testID={testID}
      style={[{ width, height: size }, style]}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? "image" : undefined}
      importantForAccessibility={accessibilityLabel ? "yes" : "no-hide-descendants"}
    >
      <Image
        source={ILLUSTRATIONS[id]}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        contentPosition="bottom"
      />
      {place && accessory && accessorySize ? (
        <Image
          source={ILLUSTRATIONS[accessory]}
          contentFit="contain"
          style={{
            position: "absolute",
            width: width * place.w,
            height: (width * place.w * accessorySize.height) / accessorySize.width,
            left: width * (place.x - place.w / 2),
            top: size * place.y,
          }}
        />
      ) : null}
    </View>
  );
}
