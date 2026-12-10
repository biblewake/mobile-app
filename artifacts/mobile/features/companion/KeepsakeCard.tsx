/**
 * A keepsake revealed (design direction v2 §4.8): icon, name, one line of story
 * and "Added to Keepsakes", with a soft scale-and-fade (a fade with Reduce
 * Motion), no confetti. Used by the intro flight and the return screen.
 *
 * Keepsake icons are placeholder art that isn't bundled yet (asset registry,
 * `placeholder: true`): missing art is never an error, so the icon is drawn as
 * its fallback colour with a vector glyph.
 */
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, View } from "react-native";

import { Card, Text, useTheme } from "@/components/ui";

/** A glyph per keepsake icon until the art is bundled; unknown icons get a star. */
const GLYPHS: Readonly<Record<string, React.ComponentProps<typeof Feather>["name"]>> = {
  "icon.keepsake.feather": "feather",
  "icon.keepsake.sky-sketch": "cloud",
};

export interface KeepsakeCardProps {
  title: string;
  body: string;
  /** The keepsake's icon asset id (`icon.keepsake.*`); null for a return with no keepsake. */
  iconAssetId: string | null;
  /** Show "Added to Keepsakes" (false while the claim hasn't settled). */
  added?: boolean;
  testID?: string;
}

export function KeepsakeCard({ title, body, iconAssetId, added = true, testID }: KeepsakeCardProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [reveal] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(reveal, {
      toValue: 1,
      duration: theme.reducedMotion ? 200 : 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reveal, theme.reducedMotion]);
  const scale = theme.reducedMotion ? 1 : reveal.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });

  return (
    <Animated.View style={{ opacity: reveal, transform: [{ scale }] }} accessibilityLiveRegion="polite">
      <Card testID={testID}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors["bg.sunken"],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather
              name={(iconAssetId && GLYPHS[iconAssetId]) || "star"}
              size={28}
              color={theme.colors["fill.milestone"]}
            />
          </View>
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <Text variant="headline">{title}</Text>
            <Text variant="callout">{body}</Text>
            {added && iconAssetId ? (
              <Text variant="footnote" color="text.success">
                {t("companion.intro.added")}
              </Text>
            ) : null}
          </View>
        </View>
      </Card>
    </Animated.View>
  );
}
