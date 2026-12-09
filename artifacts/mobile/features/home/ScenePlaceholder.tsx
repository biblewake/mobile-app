import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";

import { Text, useTheme } from "@/components/ui";

/**
 * Scene palette from DESIGN_DIRECTION §6.1: art only, never UI or text. The
 * placeholder plates stand in for the founder's Ark deck art (D-004, D-020)
 * until A4's scene layers and the Rive dove arrive (BW-G2-04, BW-G2-06).
 */
const SCENE = {
  skyDay: "#A9CBE3",
  skyMist: "#E3F0F6",
  dawnPeach: "#F2B880",
  seaDeep: "#2E6E8E",
  seaShallow: "#7FB3C8",
  arkWood: "#8A5E3C",
  arkWoodDark: "#6B4A30",
} as const;

/**
 * Home's scene slot (DESIGN_DIRECTION §4.1: the top ~40% of the screen). The
 * first item on Home, inside the screen padding, rounded `radius.xl` with a
 * 2 pt `border.subtle` outline. A4's `<CompanionScene>` (BW-G2-06) replaces
 * the placeholder in this slot and keeps its size.
 */
export function useHomeSceneHeight(): number {
  const { height } = useWindowDimensions();
  return Math.round(Math.min(380, Math.max(240, height * 0.4)));
}

/**
 * The Home scene's placeholder: sky, a low horizon with dawn light, calm sea
 * and the deck rail, with the narrator caption at the bottom. No dove yet:
 * the companion view replaces the empty rail.
 */
export function ScenePlaceholder({ caption }: { caption: string }) {
  const theme = useTheme();
  const height = useHomeSceneHeight();
  return (
    <View
      testID="home-scene"
      style={[styles.scene, { height, borderRadius: theme.radius.xl, borderColor: theme.colors["border.subtle"] }]}
      accessible
      accessibilityLabel={caption}
    >
      <LinearGradient colors={[SCENE.skyDay, SCENE.skyMist, SCENE.dawnPeach]} locations={[0, 0.7, 1]} style={styles.sky} />
      <LinearGradient colors={[SCENE.seaShallow, SCENE.seaDeep]} style={styles.sea} />
      <View style={styles.rail}>
        <View style={[styles.railTop, { backgroundColor: SCENE.arkWood, borderColor: SCENE.arkWoodDark }]} />
        <View style={styles.posts}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={[styles.post, { backgroundColor: SCENE.arkWoodDark }]} />
          ))}
        </View>
      </View>
      <View style={[styles.caption, { padding: theme.space[3] }]}>
        <View
          style={{
            backgroundColor: theme.colors["bg.surface"],
            borderRadius: theme.radius.pill,
            paddingHorizontal: theme.space[3],
            paddingVertical: theme.space[1],
            alignSelf: "flex-start",
          }}
        >
          <Text variant="callout">{caption}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scene: {
    overflow: "hidden",
    borderWidth: 2,
  },
  // Horizon about one third from the bottom of the scene (DESIGN_DIRECTION §4.1).
  sky: { flex: 2 },
  sea: { flex: 1 },
  rail: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 56,
  },
  railTop: {
    height: 14,
    borderBottomWidth: 3,
  },
  posts: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-around",
  },
  post: {
    width: 10,
  },
  caption: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 56,
  },
});
