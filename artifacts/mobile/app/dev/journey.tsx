/**
 * Development only: the Journey screen against sample server answers, for
 * review (every state: loading, offline, signed out, error, and progress).
 * Release builds redirect to Home. Labels are sample text, not product copy.
 */
import { Redirect } from "expo-router";
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { Chip, useTheme } from "@/components/ui";
import { JourneyScreen } from "@/features/journey/JourneyScreen";
import { setJourneySource, type JourneyFetch } from "@/features/journey/useJourney";
import type { JourneyMilestone, JourneyState } from "@/lib/contracts/reward-settlement";

const m = (milestone: string, position: number, daysRequired: number, daysDone: number, reached: boolean, reward: string): JourneyMilestone => ({
  milestone,
  position,
  titleKey: `journey.milestone.${milestone}.title`,
  released: true,
  daysRequired,
  daysDone,
  reachedAtUtc: reached ? "2026-12-10T08:00:00Z" : null,
  rewardItemId: reward,
  storyTemplateId: null,
});

function sample(total: number): JourneyState {
  const steps: [string, number, string][] = [
    ["signs_of_hope", 3, "collectible.leaf"],
    ["land_in_sight", 4, "collectible.white-feather"],
    ["place_to_rest", 7, "collectible.golden-drop"],
  ];
  let left = total;
  let current: string | null = null;
  const milestones = steps.map(([key, req, reward], i) => {
    const done = Math.min(left, req);
    left -= done;
    const reached = done === req;
    if (!reached && !current) current = key;
    return m(key, i + 1, req, done, reached, reward);
  });
  const later = (regionKey: "first_shore" | "olive_grove", position: number, titleKey: string) => ({
    regionKey,
    position,
    release: "P1" as const,
    titleKey,
    sceneAssetId: `scene.${regionKey}`,
    state: "locked_release" as const,
    milestones: [],
  });
  return {
    activeDaysTotal: total,
    current,
    serverNowUtc: new Date().toISOString(),
    chapters: [
      { regionKey: "ark", position: 1, release: "R1", titleKey: "story.region.ark.title", sceneAssetId: "scene.ark", state: current ? "current" : "completed", milestones },
      later("first_shore", 2, "story.region.firstShore.title"),
      later("olive_grove", 3, "story.region.oliveGrove.title"),
    ],
  };
}

const CASES: Record<string, () => Promise<JourneyFetch>> = {
  "2 days": async () => ({ kind: "ok", userId: "dev", journey: sample(2) }),
  "5 days": async () => ({ kind: "ok", userId: "dev", journey: sample(5) }),
  "14 days (all)": async () => ({ kind: "ok", userId: "dev", journey: sample(14) }),
  loading: () => new Promise(() => {}),
  offline: async () => ({ kind: "offline", userId: null }),
  "signed out": async () => ({ kind: "signedOut" }),
  error: async () => ({ kind: "error", userId: null }),
};

export default function DevJourney() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Playground />;
}

function Playground() {
  const theme = useTheme();
  // The fake is installed before the screen mounts (its focus effect loads first).
  const [which, setWhich] = useState(() => {
    setJourneySource(CASES["2 days"]);
    return "2 days";
  });
  useEffect(() => () => setJourneySource(), []);
  const pick = (c: string) => {
    setJourneySource(CASES[c]);
    setWhich(c);
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[1], padding: theme.space[2], paddingTop: theme.space[8] }}>
        {Object.keys(CASES).map((c) => (
          <Chip key={c} label={c} selected={c === which} onPress={() => pick(c)} />
        ))}
      </View>
      <View style={{ flex: 1 }} key={which}>
        <JourneyScreen />
      </View>
    </View>
  );
}
