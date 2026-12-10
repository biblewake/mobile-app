import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Sheet, Text, usePressMotion, useTheme } from "@/components/ui";
import { useCompanionName } from "@/features/companion";
import { useServerHome } from "@/features/home/useServerHome";
import { journeyNodes, type JourneyNode } from "@/lib/journey/pathway";

const BADGE = 112;
const LIP = 8;
/** How far regions sit left and right of the centre line. */
const SWING = 64;

const ARK_PLATE = require("@/assets/scenes/ark/fallback.png");
const DOVE = require("@/assets/rive/fallback/dove-idle.png");

/**
 * The Journey as a pathway (D-020), read bottom to top: the Ark, the First
 * Shore, the Olive Grove, then the open horizon with no label and no date
 * (DESIGN_DIRECTION §4.10). Open regions are round scene badges on a lip; the
 * dove's own still marks where it is; regions not reached yet sit under soft
 * mist, never behind a padlock. Story is fiction: the UI font, no Scripture
 * styling. Numbers only from the server (completed flights).
 */
export function JourneyPathway() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const home = useServerHome();
  const name = useCompanionName() ?? t("companion.defaultName");
  const nodes = useMemo(() => journeyNodes(home?.story.unlockedRegions), [home]);
  const [selected, setSelected] = useState<JourneyNode | null>(null);
  const scroll = useRef<ScrollView>(null);
  // Top of the screen is the far end of the journey.
  const topDown = [...nodes].reverse();

  const sheet = (() => {
    if (!selected) return null;
    const title = t(selected.titleKey as "story.region.ark.title");
    if (selected.state === "locked") {
      return {
        title,
        body: (
          <View style={{ gap: theme.space[2] }}>
            {selected.unlockedBy ? (
              <Text variant="headline" color="text.link">
                {t(`journey.unlock.${selected.unlockedBy}`)}
              </Text>
            ) : null}
            <Text variant="body" color="text.secondary">
              {t("journey.lockedBody")}
            </Text>
          </View>
        ),
        action: <Button label={t("actions.done")} variant="secondary" onPress={() => setSelected(null)} />,
      };
    }
    const flights = home?.story.completedStandardFlights;
    return {
      title,
      body: (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="body" color="text.secondary">
            {t("journey.ark.body", { name })}
          </Text>
          {selected.region === "ark" && typeof flights === "number" ? (
            <Text variant="headline">{t("journey.ark.flights", { count: flights })}</Text>
          ) : null}
        </View>
      ),
      action: (
        <Button
          testID="journey-to-home"
          icon="boat"
          label={t("journey.ark.toHome")}
          onPress={() => {
            setSelected(null);
            router.back();
          }}
        />
      ),
    };
  })();

  return (
    <View testID="journey-screen" style={[styles.root, { backgroundColor: theme.colors["bg.canvas"], paddingTop: insets.top }]}>
      <View style={[styles.header, { paddingHorizontal: theme.layout.screenPadding, gap: theme.space[2] }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("journey.back")}
          onPress={() => router.back()}
          hitSlop={8}
          style={{ width: theme.touchTarget.min, height: theme.touchTarget.min, justifyContent: "center" }}
        >
          <Ionicons name="chevron-back" size={28} color={theme.colors["text.secondary"]} />
        </Pressable>
        <Text variant="title.1" accessibilityRole="header">
          {t("journey.title")}
        </Text>
      </View>

      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingBottom: insets.bottom + theme.space[8], paddingTop: theme.space[4] }}
        showsVerticalScrollIndicator={false}
      >
        <Horizon label={t("journey.horizon")} />
        {topDown.map((node, i) => {
          const offset = (i % 2 === 0 ? -1 : 1) * SWING;
          return (
            <View key={node.region} style={styles.stop}>
              <Trail />
              <View style={[styles.region, { transform: [{ translateX: offset }] }]}>
                <RegionBadge
                  node={node}
                  label={`${t(node.titleKey as "story.region.ark.title")}, ${
                    node.state === "here" ? t("journey.here", { name }) : t(`journey.${node.state}`)
                  }`}
                  onPress={() => setSelected(node)}
                />
                {node.state === "here" ? (
                  <Image
                    source={DOVE}
                    accessible={false}
                    contentFit="contain"
                    style={[styles.dove, offset < 0 ? { left: BADGE - 18 } : { right: BADGE - 18 }]}
                  />
                ) : null}
                <View style={{ alignItems: "center", gap: 2, marginTop: theme.space[2] }}>
                  <Text variant="headline" color={node.state === "locked" ? "text.secondary" : "text.primary"}>
                    {t(node.titleKey as "story.region.ark.title")}
                  </Text>
                  <Text variant="footnote" color={node.state === "here" ? "text.success" : "text.secondary"}>
                    {node.state === "here" ? t("journey.here", { name }) : node.state === "visited" ? t("journey.visited") : t("journey.locked")}
                  </Text>
                </View>
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Sheet visible={sheet !== null} onClose={() => setSelected(null)} title={sheet?.title} closeLabel={t("actions.close")}>
        {sheet?.body}
        {sheet?.action}
      </Sheet>
    </View>
  );
}

/** A soft dashed flight path between two stops. */
function Trail() {
  const theme = useTheme();
  return <View style={[styles.trail, { borderColor: theme.colors["border.subtle"] }]} />;
}

/** The open horizon above the last region: light and mist, no label, no date. */
function Horizon({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={label} style={styles.horizonWrap}>
      <View style={[styles.horizon, { backgroundColor: theme.colors["bg.info"], borderRadius: theme.radius.pill }]}>
        <Ionicons name="sunny-outline" size={28} color={theme.colors["fill.milestone"]} />
      </View>
    </View>
  );
}

function RegionBadge({ node, label, onPress }: { node: JourneyNode; label: string; onPress: () => void }) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({ reducedMotion: theme.reducedMotion, haptic: "light" });
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, LIP] });
  const locked = node.state === "locked";
  const here = node.state === "here";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={{ width: BADGE, height: BADGE + LIP }}
    >
      <View
        style={[
          styles.badgeLip,
          { top: LIP, backgroundColor: locked ? theme.colors["border.subtle"] : here ? theme.colors["fill.brandLip"] : theme.colors["fill.milestone"] },
        ]}
      />
      <Animated.View
        style={[
          styles.badge,
          {
            borderColor: locked ? theme.colors["border.subtle"] : here ? theme.colors["fill.brand"] : theme.colors["fill.milestone"],
            backgroundColor: theme.colors["bg.info"],
            transform: [{ translateY }],
          },
        ]}
      >
        {node.region === "ark" ? (
          <Image source={ARK_PLATE} accessible={false} contentFit="cover" contentPosition="bottom" style={StyleSheet.absoluteFill} />
        ) : (
          <Ionicons name={node.region === "first_shore" ? "water-outline" : "leaf-outline"} size={40} color={theme.colors["text.link"]} />
        )}
        {/* Mist, not a padlock, over a region not reached yet. */}
        {locked ? <View style={[StyleSheet.absoluteFill, styles.mist]} /> : null}
        {locked ? <Ionicons name="cloud" size={44} color={theme.colors["text.secondary"]} style={styles.mistIcon} /> : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  stop: { alignItems: "center" },
  region: { alignItems: "center" },
  trail: {
    width: 0,
    height: 56,
    borderLeftWidth: 4,
    borderStyle: "dashed",
    marginVertical: 8,
  },
  badgeLip: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: BADGE / 2,
  },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    borderWidth: 4,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  mist: { backgroundColor: "rgba(227, 240, 246, 0.82)" },
  mistIcon: { position: "absolute" },
  dove: { position: "absolute", bottom: 34, width: 96, height: 96 },
  horizonWrap: { alignItems: "center" },
  horizon: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
});
