/**
 * The woodland at the top of a screen (V3 Home, Flock): full bleed behind the status bar, with birds
 * standing on the branch, and the curved panel that rises over it.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React, { type ReactNode } from "react";
import { View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { placeWoodland, sceneArtFor } from "@/lib/companion/companionArt";
import type { CompanionTimeOfDay } from "@/lib/contracts/companion";

import { Art } from "./Art";

/** How far the curved panel rises over the scene. */
export const PANEL_OVERLAP = 28;
/** The branch and the name labels under it need this much room above the panel. */
const BELOW_BRANCH = 96;

export interface HeroBird {
  id: string;
  /** The name on the branch: "You", or a friend's display name. */
  label: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  /** The user's own bird is larger and in the middle. */
  me?: boolean;
}

export interface WoodlandHeroProps {
  timeOfDay: CompanionTimeOfDay;
  height: number;
  birds: readonly HeroBird[];
  /** The header, laid out from the top of the screen. */
  children?: ReactNode;
  /** Bottom right, over the scene: "Flock", "Invite a friend". */
  action?: ReactNode;
  testID?: string;
}

export function WoodlandHero({ timeOfDay, height, birds, children, action, testID }: WoodlandHeroProps) {
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const branchY = height - BELOW_BRANCH;
  const place = placeWoodland({ width, height }, branchY, timeOfDay);
  const night = timeOfDay === "night";
  const shade = night ? "rgba(16,32,84,0.5)" : "rgba(241,249,255,0.72)";
  return (
    <View testID={testID} style={{ height, overflow: "hidden", backgroundColor: theme.colors["bg.info"] }}>
      <Image
        source={ILLUSTRATIONS[sceneArtFor("woodland", timeOfDay).backdrop]}
        contentFit="fill"
        style={{ position: "absolute", left: place.left, top: place.top, width: place.size, height: place.size }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {/* Keeps the title readable over the leaves. */}
      <LinearGradient
        pointerEvents="none"
        colors={[shade, shade.replace(/[\d.]+\)$/, "0)")]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: 150 }}
      />
      {children}
      <View style={{ position: "absolute", left: 0, right: 0, top: 0, height: branchY + 34, flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-end", paddingHorizontal: 16 }}
        pointerEvents="box-none">
        {birds.map((bird) => <Bird key={bird.id} {...bird} />)}
      </View>
      {action ? <View style={{ position: "absolute", right: 20, bottom: PANEL_OVERLAP + 8 }}>{action}</View> : null}
    </View>
  );
}

function Bird({ label, accessibilityLabel, onPress, me }: HeroBird) {
  const theme = useTheme();
  const body = (
    <>
      <Art name="M03-wave" height={me ? 124 : 100} style={{ marginBottom: 4 }} />
      <View style={{ minHeight: 24, minWidth: 74, maxWidth: 104, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors["bg.surface"] }}>
        <Text variant="caption" color={me ? "text.link" : "text.primary"} numberOfLines={1}>{label}</Text>
      </View>
    </>
  );
  if (!onPress) return <View accessible accessibilityLabel={accessibilityLabel ?? label} style={{ alignItems: "center" }}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} style={{ alignItems: "center" }}>
      {body}
    </Pressable>
  );
}

/** The cream panel that curves up over the hero and holds the screen's content. */
export function CurvedPanel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View
      style={[{
        marginTop: -PANEL_OVERLAP,
        borderTopLeftRadius: PANEL_OVERLAP,
        borderTopRightRadius: PANEL_OVERLAP,
        backgroundColor: theme.colors["bg.canvas"],
        paddingHorizontal: theme.layout.screenPadding,
        paddingTop: 18,
        gap: 14,
      }, style]}
    >
      {children}
    </View>
  );
}

/** A small white pill over the scene. */
export function HeroPill({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} hitSlop={10}
      style={({ pressed }) => ({ minHeight: 28, paddingHorizontal: 16, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.8 : 1 })}>
      <Text variant="label" color="text.link">{label}</Text>
      <Ionicons name="chevron-forward" size={12} color={theme.colors["text.link"]} />
    </Pressable>
  );
}
