/**
 * The flight return (`adventure.return`, design direction v2 §4.8): a full-screen
 * modal in beats, one button each. Release 1 has no choices (D-019), so it is
 * landing, then the keepsake.
 *
 * It takes no route param (navigation 1.3.0): it reads the current unclaimed run
 * from the flight store, and claims it as it opens. The story shows at once; only
 * the milestone celebration waits for the claim to settle (rule 6). Offline, the
 * claim is saved and settles later: the story still shows, and the card says it
 * will sync. With nothing to claim (claimed elsewhere, no run) it goes back Home.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useEffect, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Button, Card, Screen, Text, useTheme } from "@/components/ui";
import { usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import storyFixture from "@/fixtures/story/release-1-ark.json";
import type { FlightRun } from "@/lib/contracts/flight";
import type { PassageRef } from "@/lib/contracts/ids";
import {
  claimView,
  nextReturnBeat,
  returnStoryFor,
  type ClaimView,
  type ReturnBeat,
  type StoryContent,
} from "@/lib/flight/returnStory";

import { claimFlight, companionStore, refreshHomeState, sendCompanionEvent } from "./companionStore";
import { CompanionScene } from "./CompanionScene";
import { KeepsakeCard } from "./KeepsakeCard";

/** The bundled Release 1 story content (checked against the contracts in lib/contracts/flight.test.mjs). */
const STORY_CONTENT = storyFixture as unknown as StoryContent;

export interface FlightReturnScreenProps {
  /** The companion's name; null shows the default. */
  name?: string | null;
}

export function FlightReturnScreen({ name = null }: FlightReturnScreenProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const refOf = usePassageRef();
  /** Story and keepsake keys come from the content fixture at runtime (checked by its tests). */
  const tStory = (key: string, values?: { name: string }) => t(key as never, values as never) as unknown as string;
  const { height: windowHeight } = useWindowDimensions();
  const displayName = name || t("companion.defaultName");
  const [run, setRun] = useState<FlightRun | null>(() => companionStore.getState().snapshot?.home.activeRun ?? null);
  const [beat, dispatch] = useReducer(nextReturnBeat, "landing" as ReturnBeat);
  const [view, setView] = useState<ClaimView | null>(null);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const started = useRef(false);

  const close = () => {
    void refreshHomeState();
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.home", {}) as Href);
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  // Find the run (a cold deep link has no Home state yet), then claim it once.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      let current = companionStore.getState().snapshot?.home.activeRun ?? null;
      if (!current) {
        await refreshHomeState();
        current = companionStore.getState().snapshot?.home.activeRun ?? null;
      }
      if (!current) {
        closeRef.current();
        return;
      }
      setRun(current);
      const result = await claimFlight();
      if (result.ok) {
        setView("show");
        const milestones = result.response.adventure?.storyMilestones ?? [];
        if (result.firstDelivery && milestones.length > 0) setCelebrate(result.response.activitySessionId);
        return;
      }
      const outcome = result.outcome;
      const next: ClaimView = !outcome
        ? "waiting"
        : outcome.status === "rejected"
          ? claimView({
              status: "rejected",
              error: outcome.response.error,
              notEligibleReason: outcome.response.notEligibleReason ?? null,
              retryable: outcome.response.retryable,
            })
          : claimView(outcome);
      if (next === "close") closeRef.current();
      else setView(next);
    })();
  }, []);

  // The milestone celebration plays at the keepsake, once, after the claim settled.
  const celebrated = useRef(false);
  useEffect(() => {
    if (beat !== "keepsake" || !celebrate || celebrated.current) return;
    celebrated.current = true;
    sendCompanionEvent("activity_settled_milestone", { activitySessionId: celebrate as never, milestone: true });
  }, [beat, celebrate]);

  useEffect(() => {
    if (beat === "done") closeRef.current();
  }, [beat]);

  const header = (
    <Pressable haptic="none"
      testID="return-close"
      accessibilityRole="button"
      accessibilityLabel={t("actions.close")}
      onPress={close}
      hitSlop={12}
      style={{ minWidth: theme.touchTarget.min, minHeight: theme.touchTarget.min, justifyContent: "center" }}
    >
      <Ionicons name="close" size={30} color={theme.colors["text.secondary"]} />
    </Pressable>
  );

  if (!run) {
    return <Screen testID="return-screen">{header}</Screen>;
  }

  const story = returnStoryFor(run, STORY_CONTENT);
  const sceneHeight = Math.round(Math.min(460, Math.max(260, windowHeight * 0.5)));
  const link = story.scriptureLink;

  return (
    <Screen
      testID="return-screen"
      footer={
        beat === "landing" ? (
          <Button label={t("actions.continue")} onPress={() => dispatch("continue")} testID="return-continue" />
        ) : (
          <Button label={t("actions.done")} onPress={() => dispatch("done")} testID="return-done" />
        )
      }
    >
      {header}
      <CompanionScene variant="onboarding" height={sceneHeight} name={name} testID="return-scene" />
      {beat === "landing" ? (
        <View style={{ gap: theme.space[2] }} accessibilityLiveRegion="polite">
          <Text variant="title.2" align="center">
            {tStory(story.titleKey, { name: displayName })}
          </Text>
          <Text variant="body" align="center">
            {tStory(story.storyKey, { name: displayName })}
          </Text>
        </View>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          <KeepsakeCard
            testID="return-keepsake"
            title={story.keepsake ? tStory(story.keepsake.nameKey) : tStory(story.titleKey, { name: displayName })}
            body={tStory(story.storyKey, { name: displayName })}
            iconAssetId={story.keepsake?.iconAssetId ?? null}
            added={view === "show"}
          />
          {view === "waiting" ? (
            <Text variant="footnote" color="text.secondary" align="center">
              {t("companion.return.syncing")}
            </Text>
          ) : null}
          {link ? (
            // Scripture stays apart from the story (rule 8): its own card, the reference and the edition.
            <Card testID="return-scripture">
              <View style={{ gap: theme.space[1] }}>
                <Text variant="footnote" color="text.secondary">
                  {t("companion.return.fromScripture")}
                </Text>
                <Text variant="scripture.ref">
                  {t("bible.withEdition", {
                    edition: t("bible.editionShort.engwebp"),
                    ref: refOf({
                      book: link.ref.book as PassageRef["book"],
                      chapter: link.ref.chapter,
                      verse: link.ref.verseStart,
                      ...(link.ref.verseEnd !== link.ref.verseStart ? { endVerse: link.ref.verseEnd } : {}),
                    }),
                  })}
                </Text>
              </View>
            </Card>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
