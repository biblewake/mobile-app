/**
 * Journey (Figma page 03 "Journey — Chapter 1 / Signs of hope", D-031, D-033).
 *
 * A story, not a game map: the chapters in order with completed, current and
 * upcoming states, the current milestone as "x of y Scripture days", reached
 * milestones with their collectible, and the chapters after the Ark as coming
 * soon. No flight timer, no energy, no destination picker. Every number comes
 * from the server (`get_journey()`); missed days never take progress away.
 * One next step: "Continue in the Word" opens Memorize.
 */
import { Image } from "expo-image";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  OfflineState,
  ProgressBar,
  Screen,
  StreakPill,
  Text,
  useTheme,
} from "@/components/ui";
import { Companion, Scene } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { useServerHome } from "@/features/home/useServerHome";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { CHAPTER_THUMB, daysToGo, journeyView, type ChapterView, type MilestoneView } from "@/lib/journey/journeyView";

import { useJourney, type JourneyFetch } from "./useJourney";
import { discoveries } from "@/lib/companion/profile";
import { MilestoneCelebration } from "./MilestoneCelebration";

function JourneyStreak() {
  const home = useServerHome();
  return home ? <StreakPill days={home.streak.current} testID="journey-streak" /> : null;
}

export function JourneyScreen({ preview }: { preview?: () => Promise<JourneyFetch> }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { status, journey, stale, reload } = useJourney(preview);
  const [selected, select] = React.useState<string | null>(null);
  const reward = selected && journey && discoveries(journey).find(row => row.reached && row.id === selected);
  const view = journey ? journeyView(journey) : null;
  // Story keys come from the server's rows (checked against the locale in lib/journey tests).
  const tk = (key: string, values?: Record<string, unknown>) => t(key as never, values as never) as unknown as string;

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.home", {}) as Href);
  };
  const toWord = () => router.push(hrefForScreen("tabs.memorize", {}) as Href);

  const header = (
    <View style={[styles.row, { gap: theme.space[3] }]}>
      <IconButton icon="chevron-back" accessibilityLabel={t("journey.back")} onPress={back} testID="journey-back" />
      <View style={{ flex: 1 }}>
        <Text variant="title.1" accessibilityRole="header">
          {t("journey.title")}
        </Text>
        <Text variant="callout" color="text.secondary">
          {t("journey.subtitle")}
        </Text>
      </View>
      {view && !preview && !stale ? <JourneyStreak /> : null}
    </View>
  );

  if (!view) {
    return (
      <Screen testID="journey-screen">
        {header}
        {status === "loading" ? <LoadingState testID="journey-loading" /> : null}
        {status === "offline" ? <OfflineState testID="journey-offline" onRetry={reload} /> : null}
        {status === "error" ? <ErrorState testID="journey-error" onRetry={reload} /> : null}
        {status === "signedOut" ? (
          <EmptyState
            testID="journey-signed-out"
            icon="map-outline"
            art={<Companion pose="waving" size={120} />}
            title={t("journey.signedOut.title")}
            body={t("journey.signedOut.body")}
          />
        ) : null}
      </Screen>
    );
  }

  if (reward) {
    return <MilestoneCelebration reward={reward} resume={() => select(null)}
      home={() => router.replace(hrefForScreen("tabs.home", {}) as Href)} />;
  }
  const next = view.next;
  const nextTitle = next ? tk(next.titleKey) : "";
  const helper = next ? t("journey.next", { count: daysToGo(next), title: nextTitle }) : t("journey.allReached");

  return (
    <Screen
      testID="journey-screen"
      footer={
        <View style={{ gap: theme.space[2] }}>
          <Button label={t("journey.cta")} icon="book-outline" onPress={toWord} testID="journey-continue" />
          <Text variant="footnote" color="text.secondary" align="center">
            {helper}
          </Text>
        </View>
      }
    >
      {header}
      {stale ? (
        <Text variant="footnote" color="text.secondary" testID="journey-stale">
          {t("ui.state.offline.title")}
        </Text>
      ) : null}

      <Card tone="bg.info" testID="journey-hero">
        <View style={[styles.row, { gap: theme.space[3] }]}>
          <View style={{ flex: 1, gap: theme.space[2] }}>
            <Text variant="eyebrow" color="text.link">
              {t("journey.hero.eyebrow")}
            </Text>
            <Text variant="title.2">{t("journey.hero.title")}</Text>
            <Text variant="callout" color="text.secondary">
              {t("journey.hero.body")}
            </Text>
          </View>
          <Companion pose="waving" size={104} />
        </View>
      </Card>

      <View style={[styles.row, { justifyContent: "space-between", marginTop: theme.space[2] }]}>
        <Text variant="title.2" accessibilityRole="header">
          {t("journey.chapters.title")}
        </Text>
        <Text variant="callout" color="text.secondary">
          {t("journey.chapters.started", { count: view.startedCount, total: view.chapters.length })}
        </Text>
      </View>

      <View style={{ gap: theme.space[3] }}>
        {view.chapters.map((c, i) => (
          <ChapterRow key={c.regionKey} chapter={c} last={i === view.chapters.length - 1} tk={tk} select={select} />
        ))}
      </View>

      <Text variant="callout" color="text.secondary" align="center">
        {t("journey.footer")}
      </Text>
    </Screen>
  );
}

type Tk = (key: string, values?: Record<string, unknown>) => string;

function ChapterRow({ chapter, last, tk, select }: { chapter: ChapterView; last: boolean; tk: Tk; select: (id: string) => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const active = chapter.display === "current" || chapter.display === "completed";
  const eyebrow = t(`journey.chapter.eyebrow.${chapter.display}`, { number: chapter.number });
  const subtitle = t(`journey.chapter.subtitle.${chapter.regionKey}`);
  const title = tk(chapter.titleKey);

  return (
    <View style={[styles.row, { alignItems: "stretch", gap: theme.space[3] }]} testID={`journey-chapter-${chapter.regionKey}`}>
      {/* The timeline: a numbered marker and the line to the next chapter. */}
      <View style={{ alignItems: "center", width: 36 }}>
        <View
          style={[
            styles.marker,
            { backgroundColor: active ? theme.colors["fill.brandBright"] : theme.colors["fill.track"] },
          ]}
        >
          <Text variant="headline" color={active ? "text.onBrand" : "text.secondary"}>
            {chapter.display === "completed" ? "✓" : String(chapter.number)}
          </Text>
        </View>
        {!last ? <View style={[styles.line, { backgroundColor: theme.colors["fill.track"] }]} /> : null}
      </View>

      <View style={{ flex: 1 }}>
        {chapter.display === "current" || chapter.display === "completed" ? (
          <Card
            style={{ borderWidth: 2, borderColor: theme.colors[chapter.display === "current" ? "border.brand" : "border.subtle"] }}
            accessibilityLabel={`${eyebrow}. ${title}. ${subtitle}`}
          >
            <View style={{ gap: theme.space[3] }}>
              <View style={{ borderRadius: theme.radius.lg, overflow: "hidden" }}>
                <Scene chapter={chapter.regionKey} timeOfDay="day" height={120} />
                <View style={{ position: "absolute", top: theme.space[3], left: theme.space[3] }}>
                  <Badge label={eyebrow} tone={chapter.display === "completed" ? "success" : "brand"} />
                </View>
              </View>
              <View style={{ gap: theme.space[1] }}>
                <Text variant="title.2">{title}</Text>
                <Text variant="callout" color="text.secondary">
                  {subtitle}
                </Text>
              </View>
              {chapter.current ? <MilestoneProgress milestone={chapter.current} tk={tk} /> : null}
              {chapter.reached.length > 0 ? <Discoveries reached={chapter.reached} tk={tk} select={select} /> : null}
            </View>
          </Card>
        ) : (
          <Card accessibilityLabel={`${eyebrow}. ${title}. ${subtitle}`}>
            <View style={[styles.row, { gap: theme.space[3] }]}>
              <Image
                source={ILLUSTRATIONS[CHAPTER_THUMB[chapter.regionKey]]}
                style={{ width: 96, height: 72, borderRadius: theme.radius.md }}
                contentFit="cover"
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="eyebrow" color="text.secondary">
                  {eyebrow}
                </Text>
                <Text variant="headline">{title}</Text>
                <Text variant="footnote" color="text.secondary">
                  {subtitle}
                </Text>
                <Text variant="footnote" color="text.tertiary">
                  {chapter.display === "comingSoon"
                    ? t("journey.chapter.comingSoon")
                    : chapter.afterTitleKey
                      ? t("journey.chapter.after", { title: tk(chapter.afterTitleKey) })
                      : ""}
                </Text>
              </View>
            </View>
          </Card>
        )}
      </View>
    </View>
  );
}

function MilestoneProgress({ milestone, tk }: { milestone: MilestoneView; tk: Tk }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const title = tk(milestone.titleKey);
  return (
    <View
      testID="journey-milestone"
      style={{ backgroundColor: theme.colors["bg.success"], borderRadius: theme.radius.lg, padding: theme.space[3] }}
      accessible
      accessibilityLabel={t("journey.milestone.progressLabel", {
        title,
        done: milestone.daysDone,
        count: milestone.daysRequired,
      })}
    >
      <View style={[styles.row, { gap: theme.space[3] }]}>
        {milestone.collectible ? (
          // A tinted disc, so light collectibles (the white feather) read on the green.
          <View style={[styles.disc, { backgroundColor: theme.colors["bg.info"] }]}>
            <Image source={ILLUSTRATIONS[milestone.collectible]} style={{ width: 36, height: 36 }} contentFit="contain" />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <Text variant="headline">{title}</Text>
          <Text variant="footnote" color="text.secondary">
            {t("journey.milestone.days", { done: milestone.daysDone, count: milestone.daysRequired })}
          </Text>
          <View style={[styles.row, { gap: theme.space[2] }]}>
            <ProgressBar progress={milestone.progress} style={{ flex: 1 }} />
            <Text variant="label" color="text.success">
              {t("journey.milestone.percent", { percent: milestone.percent })}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function Discoveries({ reached, tk, select }: { reached: MilestoneView[]; tk: Tk; select: (id: string) => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ gap: theme.space[2] }} testID="journey-discoveries">
      <Text variant="eyebrow" color="text.secondary">
        {t("journey.discoveries")}
      </Text>
      <View style={[styles.row, { flexWrap: "wrap", gap: theme.space[2] }]}>
        {reached.map((m) => (
          <Pressable
            key={m.milestone}
            accessibilityRole="button"
            onPress={() => select(m.milestone)}
            accessibilityLabel={`${tk(m.titleKey)}, ${t("journey.milestone.reached")}`}
            style={[
              styles.row,
              {
                gap: theme.space[2],
                backgroundColor: theme.colors["bg.info"],
                borderRadius: theme.radius.pill,
                minHeight: 44,
                paddingHorizontal: theme.space[3],
                paddingVertical: theme.space[1],
              },
            ]}
          >
            {m.collectible ? (
              <Image source={ILLUSTRATIONS[m.collectible]} style={{ width: 20, height: 20 }} contentFit="contain" />
            ) : null}
            <Text variant="footnote">{tk(m.titleKey)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  disc: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  marker: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  line: { flex: 1, width: 3, marginTop: 4, borderRadius: 2 },
});
