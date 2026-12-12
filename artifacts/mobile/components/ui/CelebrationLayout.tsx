import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { Text } from "./Text";
import { useTheme } from "./theme";

export type CelebrationTone = "streak" | "brand" | "success";

export interface CelebrationLayoutProps {
  /** Small upper-case line at the top ("Your streak grew"). Already translated. */
  eyebrow?: string;
  /** The big display number ("8"), in Baloo 2. A server value only. */
  numeral?: string;
  /** The big art slot (the companion still, halo, stars), drawn behind/around the numeral. */
  art?: React.ReactNode;
  /** The display line ("day streak!", "You remembered it!"). Already translated. */
  headline: string;
  body?: string;
  /** Reward tiles, the week row, a quote. */
  children?: React.ReactNode;
  /** The one obvious next step ("Continue"). */
  actionLabel: string;
  onAction: () => void;
  /** A quiet way out ("Done for now"). */
  secondaryLabel?: string;
  onSecondary?: () => void;
  tone?: CelebrationTone;
  testID?: string;
}

/**
 * A full-screen celebration (Figma Session Results V2 `62:18`, `62:61`): a
 * warm wash, an eyebrow, a big art slot with an optional Baloo 2 numeral,
 * the display line, a body line, optional tiles, then a sticky primary
 * Continue with an optional text link. Static (no animation in this phase);
 * Continue works at once. Show it only after the server has settled the
 * reward (no claim gate, nothing shown before it is confirmed).
 */
export function CelebrationLayout({
  eyebrow,
  numeral,
  art,
  headline,
  body,
  children,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  tone = "streak",
  testID,
}: CelebrationLayoutProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const wash = tone === "streak" ? theme.colors["bg.streak"] : tone === "brand" ? theme.colors["bg.info"] : theme.colors["bg.success"];
  const display = tone === "streak" ? "text.celebrate" : tone === "brand" ? "text.link" : "text.success";
  return (
    <View testID={testID} style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }}>
      {/* Figma "Full screen color atmosphere": the tone fades into the canvas. */}
      <LinearGradient
        pointerEvents="none"
        colors={[wash, theme.colors["bg.canvas"]]}
        locations={[0, 0.7]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: "center",
          gap: theme.space[3],
          paddingTop: insets.top + theme.space[6],
          paddingHorizontal: theme.layout.screenPadding,
          paddingBottom: theme.space[6],
        }}
      >
        {eyebrow ? (
          <Text variant="eyebrow" color={tone === "streak" ? "text.accent" : "text.link"} align="center">
            {eyebrow}
          </Text>
        ) : null}
        <View style={{ width: "100%", minHeight: 240, alignItems: "center", justifyContent: "center" }}>
          {art}
          {numeral ? (
            <Text variant="display.celebrate" color={display} align="center" style={{ position: art ? "absolute" : "relative" }}>
              {numeral}
            </Text>
          ) : null}
        </View>
        <Text variant="display.headline" color={display} align="center" accessibilityRole="header">
          {headline}
        </Text>
        {body ? (
          <Text variant="body" align="center">
            {body}
          </Text>
        ) : null}
        {children ? <View style={{ width: "100%", gap: theme.space[3], marginTop: theme.space[3] }}>{children}</View> : null}
      </ScrollView>
      <View style={{ paddingHorizontal: theme.layout.screenPadding, paddingTop: theme.space[3], paddingBottom: Math.max(insets.bottom, theme.space[4]), gap: theme.space[1] }}>
        <Button label={actionLabel} onPress={onAction} testID={testID ? `${testID}-continue` : undefined} />
        {secondaryLabel && onSecondary ? <Button variant="ghost" label={secondaryLabel} onPress={onSecondary} fullWidth /> : null}
      </View>
    </View>
  );
}
