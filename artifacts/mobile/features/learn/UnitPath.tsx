import { useRouter, type Href } from "expo-router";
import { Image } from "expo-image";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Button, Card, Screen, Sheet, Text, useTheme } from "@/components/ui";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { pathNodes, unitComplete, type PathNode } from "@/lib/learn/path";
import { hrefForScreen } from "@/features/shell/deepLinks";

import { localized, orderedPassages, passageText, RELEASE_EDITION, usePassageRef } from "./content";
import { NODE_SIZE, PathNodeButton } from "./PathNode";
import { useLearnProgress } from "./progress";
import { useDueReviews } from "./review/useDueReviews";

/** How far the path swings left and right of the centre line, in points. */
const SWING = 72;

// The founder-approved dove still (D-022), until A4's companion view is in.
const DOVE = require("@/assets/rive/fallback/dove-idle.png");

type Selected = { kind: "passage"; node: PathNode; passage: Passage } | { kind: "trophy" } | null;

/**
 * A unit as a winding path of passages (DESIGN_DIRECTION §4.3, Duolingo's path
 * on Mobbin): the unit banner, one node per passage in teaching order, the
 * dove perched beside the current node, and a trophy at the end. Plain UI on
 * the canvas, so it never looks like the Journey (P1).
 */
export function UnitPath({ bundle }: { bundle: ContentBundle }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const refOf = usePassageRef();
  const passages = useMemo(() => orderedPassages(bundle), [bundle]);
  const completed = useLearnProgress(bundle.unit.path);
  const nodes = useMemo(() => pathNodes(passages.map((p) => p.slug), completed), [passages, completed]);
  const complete = unitComplete(nodes);
  const [selected, setSelected] = useState<Selected>(null);
  const count = passages.length;
  const reviews = useDueReviews(bundle);

  const startLesson = (passage: Passage) => {
    setSelected(null);
    router.push(
      hrefForScreen("activity.lesson", {
        pathway: bundle.pathway.slug,
        unit: bundle.unit.slug,
        passage: passage.slug,
      }) as Href,
    );
  };

  const sheet = (() => {
    if (!selected) return null;
    if (selected.kind === "trophy") {
      return {
        title: t("learn.path.unitDone"),
        body: (
          <Text variant="body" color="text.secondary">
            {complete ? t("learn.path.trophyEarned") : t("learn.path.trophy")}
          </Text>
        ),
        action: <Button label={t("actions.done")} variant="secondary" onPress={() => setSelected(null)} />,
      };
    }
    const { node, passage } = selected;
    const ref = refOf(passage.ref);
    if (node.state === "locked") {
      const previous = passages[node.position - 2];
      return {
        title: ref,
        body: (
          <Text variant="body" color="text.secondary">
            {t("learn.path.locked", { ref: previous ? refOf(previous.ref) : ref })}
          </Text>
        ),
        action: <Button label={t("actions.done")} variant="secondary" onPress={() => setSelected(null)} />,
      };
    }
    return {
      title: ref,
      body: (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="footnote" color="text.secondary">
            {t("learn.path.passageOf", { position: node.position, count })}
          </Text>
          <Text variant="scripture.md">{passageText(bundle, passage)}</Text>
          <Text variant="scripture.ref" color="text.accent">
            {t("bible.withEdition", { ref, edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp") })}
          </Text>
        </View>
      ),
      action: (
        <View style={{ gap: theme.space[2] }}>
          <Button
            testID="learn-start-lesson"
            icon="play"
            label={node.state === "done" ? t("learn.path.practiceAgain") : t("learn.path.startLesson")}
            onPress={() => startLesson(passage)}
          />
          {node.state === "done" ? (
            <Button
              testID="learn-confess"
              icon="heart-outline"
              variant="secondary"
              label={t("learn.path.confess")}
              onPress={() => {
                setSelected(null);
                router.push(hrefForScreen("activity.confession", { confession: passage.slug }) as Href);
              }}
            />
          ) : null}
        </View>
      ),
    };
  })();

  return (
    <Screen inTabs testID="learn-path">
      <UnitBanner
        caption={t("learn.path.sectionUnit", { section: bundle.pathway.position, unit: bundle.unit.position })}
        title={localized(bundle.unit.title, i18n.language)}
        pathway={localized(bundle.pathway.title, i18n.language)}
      />

      {reviews.loaded && reviews.due.length > 0 ? (
        <Card tone="bg.info" testID="learn-review-card">
          <View style={{ gap: theme.space[3] }}>
            <Text variant="headline">{t("review.cardTitle")}</Text>
            <Text variant="body" color="text.secondary">
              {t("review.cardBody", { count: reviews.due.length })}
            </Text>
            <Button
              testID="learn-start-review"
              icon="refresh"
              label={t("review.start")}
              onPress={() => router.push(hrefForScreen("activity.review", {}) as Href)}
            />
          </View>
        </Card>
      ) : null}

      <View style={[styles.path, { gap: theme.space[5] }]}>
        {nodes.map((node, index) => {
          const passage = passages[index];
          const ref = refOf(passage.ref);
          const icon = node.state === "done" ? "checkmark" : node.state === "locked" ? "lock-closed" : "book";
          return (
            <View key={node.slug} style={[styles.row, { transform: [{ translateX: node.offset * SWING }] }]}>
              {node.state === "current" ? (
                <Image
                  source={DOVE}
                  style={[styles.dove, node.offset > 0 ? { right: NODE_SIZE + 16 } : { left: NODE_SIZE + 16 }]}
                  contentFit="contain"
                  accessibilityIgnoresInvertColors
                  accessible={false}
                />
              ) : null}
              <PathNodeButton
                testID={`learn-node-${node.position}`}
                state={node.state}
                icon={icon}
                calloutLabel={node.state === "current" ? t("learn.path.start") : undefined}
                accessibilityLabel={`${t("learn.path.nodeLabel", { ref, position: node.position, count })}, ${t(`learn.path.state.${node.state}`)}`}
                onPress={() => setSelected({ kind: "passage", node, passage })}
              />
            </View>
          );
        })}
        <View style={[styles.row, { transform: [{ translateX: 0 }] }]}>
          <PathNodeButton
            testID="learn-trophy"
            state={complete ? "done" : "locked"}
            icon="trophy"
            accessibilityLabel={t("learn.path.trophyLabel")}
            onPress={() => setSelected({ kind: "trophy" })}
          />
        </View>
      </View>

      <Sheet visible={sheet !== null} onClose={() => setSelected(null)} title={sheet?.title} closeLabel={t("actions.close")}>
        {sheet?.body}
        {sheet?.action}
      </Sheet>
    </Screen>
  );
}

/** The unit's banner at the top of the path: olive, on a lip, like a game level header. */
function UnitBanner({ caption, title, pathway }: { caption: string; title: string; pathway: string }) {
  const theme = useTheme();
  return (
    <View style={{ paddingBottom: theme.pressLip.height }}>
      <View
        style={[
          StyleSheet.absoluteFill,
          { top: theme.pressLip.height, backgroundColor: theme.colors["fill.brandLip"], borderRadius: theme.radius.lg },
        ]}
      />
      <View
        accessible
        accessibilityRole="header"
        style={{
          backgroundColor: theme.colors["fill.brand"],
          borderRadius: theme.radius.lg,
          padding: theme.space[4],
          gap: theme.space[1],
        }}
      >
        <Text variant="caption" color="text.onBrand" style={styles.caps}>
          {caption}
        </Text>
        <Text variant="title.2" color="text.onBrand">
          {title}
        </Text>
        <Text variant="footnote" color="text.onBrand">
          {pathway}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  path: {
    alignItems: "center",
    paddingTop: 24,
    paddingBottom: 24,
  },
  row: {
    alignItems: "center",
    justifyContent: "flex-end",
  },
  // The still has wide transparent margins; this size and offset stand its feet on the node's base line.
  dove: {
    position: "absolute",
    bottom: -14,
    width: 124,
    height: 124,
  },
  caps: {
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
});
