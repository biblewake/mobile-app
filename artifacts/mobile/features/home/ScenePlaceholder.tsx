import React from "react";
import { StyleSheet, View } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { Companion, Scene } from "@/features/companion";

/**
 * The Ark at first light, with the dove waving on the deck and the narrator
 * caption at the top: the founder's Figma art (G3.5), static. Used where a
 * scene is shown before the companion is live (the welcome step). The API is
 * unchanged from the placeholder plates it replaces; Phase 2 redesigns the
 * screens around it.
 */
export function ScenePlaceholder({ caption }: { caption: string }) {
  const theme = useTheme();
  return (
    <Scene
      testID="home-scene"
      chapter="woodland"
      timeOfDay="morning"
      height={260}
      style={[styles.scene, { borderRadius: theme.radius.xl, borderColor: theme.colors["border.subtle"] }]}
      perch={(width) => <Companion pose="waving" size={width * 1.6} />}
    >
      <View style={[styles.caption, { padding: theme.space[3] }]} accessible accessibilityLabel={caption}>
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
    </Scene>
  );
}

const styles = StyleSheet.create({
  scene: { borderWidth: 2 },
  caption: { position: "absolute", top: 0, left: 0, right: 0 },
});
