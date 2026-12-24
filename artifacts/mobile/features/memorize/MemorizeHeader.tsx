import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton, ProgressBar, Text, useTheme } from "@/components/ui";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";

export interface MemorizeHeaderProps {
  /** The screen title ("Memorize"), or none on the pathway screen. Already translated. */
  title?: string;
  /** Right of the title: the streak pill. */
  titleRight?: React.ReactNode;
  /** A back control (the pathway screen). Already translated. */
  back?: { label: string; onPress: () => void };
  /** Small upper-case line above the pathway title. Already translated. */
  eyebrow: string;
  heading: string;
  /** The progress card's line ("2 of 6 verses introduced"), or none before progress loads. */
  progressLabel?: string;
  progress: number;
  testID?: string;
}

/**
 * The full-bleed Memorize header (Figma Memorize Home V2 `35:3`, Pathway `37:3`): the mountain
 * landscape behind a readability gradient, the waving dove on its own layer, the pathway title
 * and a "n of N introduced" card. The landscape is a thematic header, not a Journey region.
 */
export function MemorizeHeader({ title, titleRight, back, eyebrow, heading, progressLabel, progress, testID }: MemorizeHeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View testID={testID} style={{ minHeight: insets.top + 196, paddingTop: insets.top + theme.space[3], paddingBottom: theme.space[8] }}>
      <Image
        source={ILLUSTRATIONS.mountains}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="bottom"
        accessible={false}
        accessibilityIgnoresInvertColors
      />
      {/* Readability: the canvas fades over the sky so the dark title stays legible. */}
      <LinearGradient
        pointerEvents="none"
        colors={[theme.colors["bg.canvas"], `${theme.colors["bg.canvas"]}00`]}
        locations={[0.15, 0.75]}
        style={StyleSheet.absoluteFill}
      />
      <Image
        source={ILLUSTRATIONS[stillFor("M03-wave")]}
        style={[styles.dove, { bottom: theme.space[8], height: progressLabel ? 148 : 116 }]}
        contentFit="contain"
        accessible={false}
        accessibilityIgnoresInvertColors
      />
      <View style={{ paddingHorizontal: theme.layout.screenPadding, gap: theme.space[2] }}>
        {title || titleRight || back ? (
          <View style={[styles.titleRow, { gap: theme.space[3] }]}>
            {back ? <IconButton icon="chevron-back" variant="outlined" accessibilityLabel={back.label} onPress={back.onPress} testID="memorize-back" /> : null}
            {title ? (
              <Text variant={back ? "title.3" : "title.1"} accessibilityRole="header" style={styles.grow}>
                {title}
              </Text>
            ) : (
              <View style={styles.grow} />
            )}
            {titleRight}
          </View>
        ) : null}
        <View style={{ gap: theme.space[1], marginTop: theme.space[3], maxWidth: "62%" }}>
          <Text variant="eyebrow" color="text.link">
            {eyebrow}
          </Text>
          <Text variant="title.1" accessibilityRole={title ? undefined : "header"}>
            {heading}
          </Text>
        </View>
        {progressLabel ? (
          <View
            accessible
            accessibilityLabel={progressLabel}
            style={[
              styles.progressCard,
              { backgroundColor: theme.colors["bg.surface"], borderRadius: theme.radius.md, padding: theme.space[3], gap: theme.space[2], marginTop: theme.space[2] },
            ]}
          >
            <Text variant="label" color="text.link">
              {progressLabel}
            </Text>
            <ProgressBar progress={progress} fill="fill.success" height={8} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  grow: {
    flex: 1,
  },
  dove: {
    position: "absolute",
    right: 12,
    width: "29%",
    maxWidth: 112,
  },
  progressCard: {
    alignSelf: "flex-start",
    width: "62%",
    opacity: 0.96,
  },
});
