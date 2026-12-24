/**
 * Development only: every illustration from the founder's Figma library, through
 * the components screens use (`Companion`, `Scene`), for review. Labels are
 * sample text for review, not product copy, so they are not i18n keys.
 */
import { Image } from "expo-image";
import React from "react";
import { View } from "react-native";

import { Card, Text, useTheme } from "@/components/ui";
import { COMPANION_TIMES_OF_DAY } from "@/lib/contracts/companion";
import { REGION_KEYS } from "@/lib/contracts/flight";
import {
  COMPANION_ACCESSORIES,
  COMPANION_EXPRESSIONS,
  COMPANION_POSES,
  POSE_FOR_STATE,
  companionArtFor,
} from "@/lib/companion/companionArt";

import { Companion } from "@/features/companion/Companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { Scene } from "@/features/companion/Scene";

const COLLECTIBLES = ["white-feather", "leaf", "rock", "pink-shell", "yellow-flower", "blue-butterfly", "golden-drop"];
const EXTRA_SCENES = ["noah-release-dove", "noah-release-dove-wide", "dove-in-nest", "ark-with-nest", "water"];

export function IllustrationGallery() {
  const theme = useTheme();
  const wrap = {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: theme.space[3],
    alignItems: "flex-end" as const,
  };
  const label = (s: string) => (
    <Text variant="caption" color="text.secondary" numberOfLines={2} style={{ width: 92 }}>
      {s}
    </Text>
  );
  const tile = (key: string, node: React.ReactNode, caption: string) => (
    <View key={key} style={{ alignItems: "center", gap: theme.space[1] }}>
      {node}
      {label(caption)}
    </View>
  );

  return (
    <View style={{ gap: theme.space[3] }} testID="illustration-gallery">
      <Card>
        <Text variant="headline">Poses (dove)</Text>
        <View style={wrap}>{COMPANION_POSES.map((pose) => tile(pose, <Companion libraryArt pose={pose} size={84} />, pose))}</View>
      </Card>
      <Card>
        <Text variant="headline">Expressions (resolved pose)</Text>
        <View style={wrap}>
          {COMPANION_EXPRESSIONS.map((e) =>
            tile(e, <Companion libraryArt expression={e} size={84} />, `${e} → ${companionArtFor({ expression: e }).pose}`),
          )}
        </View>
      </Card>
      <Card>
        <Text variant="headline">Fledgling (growth stage 0)</Text>
        <View style={wrap}>
          {(["standing", "waving", "holdingBranch"] as const).map((pose) =>
            tile(pose, <Companion libraryArt growthStage={0} pose={pose} size={84} />, pose),
          )}
        </View>
      </Card>
      <Card>
        <Text variant="headline">Contract states → stills</Text>
        <View style={wrap}>
          {Object.entries(POSE_FOR_STATE).map(([state, p]) =>
            tile(
              state,
              p ? <Companion libraryArt {...p} size={84} /> : <View style={{ width: 52, height: 84 }} />,
              p ? state : `${state} (none)`,
            ),
          )}
        </View>
      </Card>
      <Card>
        <Text variant="headline">Accessories (front standing)</Text>
        <View style={wrap}>{COMPANION_ACCESSORIES.map((a) => tile(a, <Companion libraryArt accessory={a} size={110} />, a))}</View>
      </Card>
      <Card>
        <Text variant="headline">Scenes: chapter × time of day</Text>
        <View style={{ gap: theme.space[2] }}>
          {REGION_KEYS.map((chapter) =>
            COMPANION_TIMES_OF_DAY.map((tod) => (
              <View key={`${chapter}-${tod}`} style={{ gap: theme.space[1] }}>
                {label(`${chapter} · ${tod}`)}
                <Scene
                  chapter={chapter}
                  timeOfDay={tod}
                  height={150}
                  style={{ borderRadius: theme.radius.lg }}
                  perch={(w) => (
                    <Companion libraryArt
                      pose={tod === "night" ? "standing" : "waving"}
                      expression={tod === "night" ? "sleepy" : "neutral"}
                      size={w * 1.6}
                    />
                  )}
                />
              </View>
            )),
          )}
        </View>
      </Card>
      <Card>
        <Text variant="headline">Collectibles</Text>
        <View style={wrap}>
          {COLLECTIBLES.map((id) =>
            tile(id, <Image source={ILLUSTRATIONS[id]} style={{ width: 56, height: 56 }} contentFit="contain" />, id),
          )}
        </View>
      </Card>
      <Card>
        <Text variant="headline">Other scene art</Text>
        <View style={wrap}>
          {EXTRA_SCENES.map((id) =>
            tile(id, <Image source={ILLUSTRATIONS[id]} style={{ width: 92, height: 92 }} contentFit="contain" />, id),
          )}
        </View>
      </Card>
    </View>
  );
}
