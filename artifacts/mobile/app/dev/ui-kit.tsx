/**
 * Development-only gallery of the shared UI (BW-G2-03), used for review
 * screenshots. Release builds redirect to Home, so it never ships as a screen.
 * Labels here are sample text, not product copy, so they are not i18n keys.
 */
import { Redirect } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";

import { Button, Card, Chip, EmptyState, Pill, ProgressBar, ProgressRing, Screen, Sheet, Text, useTheme } from "@/components/ui";

export default function UiKitScreen() {
  const theme = useTheme();
  const [sheet, setSheet] = useState(false);
  const [pillars, setPillars] = useState<Record<string, boolean>>({ Wake: true, Memorize: false, Confess: true });
  const [readiness, setReadiness] = useState(35);

  if (!__DEV__) return <Redirect href="/" />;

  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: theme.space[2], alignItems: "center" as const };

  return (
    <Screen title="UI kit" headerRight={<Pill icon="flame" tone="streak" label="12" accessibilityLabel="12 day streak" />}>
      <Text variant="callout" color="text.secondary">
        Shared components over tokens.ts. Fonts: {theme.fontsReady ? "Inter + Baloo 2 + Literata" : "system fallback"}. Reduce
        Motion: {theme.reducedMotion ? "on" : "off"}.
      </Text>

      <Card>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="headline">Buttons (press lip)</Text>
          <Button label="Let Pip fly" icon="paper-plane" onPress={() => setReadiness((r) => Math.min(60, r + 20))} />
          <Button label="Not now" variant="secondary" onPress={() => setReadiness(0)} />
          <View style={row}>
            <Button label="Small" size="md" onPress={() => {}} />
            <Button label="Secondary" size="md" variant="secondary" onPress={() => {}} />
            <Button label="Link" size="md" variant="ghost" onPress={() => {}} />
            <Button label="Disabled" size="md" disabled />
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="headline">Readiness · {readiness} / 60</Text>
          <ProgressBar progress={readiness / 60} segments={3} accessibilityLabel={`${readiness} of 60`} />
          <ProgressBar progress={0.7} fill="fill.streak" height={12} />
          <ProgressBar progress={1.4} fill="fill.milestone" height={12} />
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="headline">Pillar rings and chips</Text>
          <View style={[row, { gap: theme.space[5] }]}>
            {Object.entries(pillars).map(([name, done], i) => (
              <View key={name} style={{ alignItems: "center", gap: theme.space[1] }}>
                <ProgressRing progress={done ? 1 : [0.2, 0.6, 0.4][i]} accessibilityLabel={name}>
                  <Text variant="caption" color={done ? "text.success" : "text.secondary"}>
                    {done ? "✓" : `${Math.round([0.2, 0.6, 0.4][i] * 100)}%`}
                  </Text>
                </ProgressRing>
                <Text variant="caption" color="text.secondary">
                  {name}
                </Text>
              </View>
            ))}
          </View>
          <View style={row}>
            {Object.keys(pillars).map((name) => (
              <Chip
                key={name}
                label={name}
                selected={pillars[name]}
                onPress={() => setPillars((p) => ({ ...p, [name]: !p[name] }))}
              />
            ))}
            <Chip label="Disabled" disabled />
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="headline">Pills and type</Text>
          <View style={row}>
            <Pill icon="flame" tone="streak" label="12" />
            <Pill icon="star" tone="milestone" label="340 XP" />
            <Pill icon="paper-plane" tone="brand" label="Ready to fly" onPress={() => setSheet(true)} />
            <Pill label="Genesis 8:11 · WEB" />
          </View>
          <Text variant="display.time">6:30</Text>
          <Text variant="title.2">Section title</Text>
          <Text variant="scripture.lg">
            Your word is a lamp to my feet, and a light for my path.
          </Text>
          <Text variant="scripture.ref" color="text.accent">
            Psalm 119:105 · WEB
          </Text>
        </View>
      </Card>

      <Card onPress={() => setSheet(true)} accessibilityLabel="Open the sheet">
        <Text variant="headline">Pressable card</Text>
        <Text variant="body" color="text.secondary">
          Tap to open the sheet. It pushes down onto its lip.
        </Text>
      </Card>

      <Card tone="bg.sunken" padding={0}>
        <EmptyState
          icon="alarm-outline"
          title="No alarms yet"
          body="Set a morning alarm and wake up to Scripture."
          actionLabel="Add an alarm"
          onAction={() => {}}
        />
      </Card>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Ready to fly" closeLabel="Close">
        <Text variant="body" color="text.secondary">
          Scripture practice fills the readiness bar. A full bar means Pip can take today's flight.
        </Text>
        <Button label="Got it" onPress={() => setSheet(false)} />
      </Sheet>
    </Screen>
  );
}
