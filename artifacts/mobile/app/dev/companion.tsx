/** Development only: the illustrations, and the dove reacting to the contract's app events. No sound. */
import { Redirect } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";

import { IllustrationGallery } from "@/components/dev/IllustrationGallery";
import { Button, Card, Screen, Text, useTheme } from "@/components/ui";
import { CompanionView, useCompanionEvents } from "@/features/companion";
import { newActivitySessionId } from "@/features/settlement";
import type { ActivitySessionId } from "@/lib/contracts/ids";

export default function CompanionPlayground() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Playground />;
}

function Playground() {
  const theme = useTheme();
  const { send } = useCompanionEvents();
  const [gallery, setGallery] = useState(false);
  const btn = (label: string, onPress: () => void) => <Button key={label} label={label} size="md" variant="secondary" onPress={onPress} />;
  const settled = (milestone: boolean) => ({ activitySessionId: newActivitySessionId() as ActivitySessionId, milestone });
  if (gallery) {
    return (
      <Screen title="Illustrations">
        {btn("Back", () => setGallery(false))}
        <IllustrationGallery />
      </Screen>
    );
  }
  return (
    <Screen title="Companion">
      <View style={{ alignItems: "center" }}><CompanionView size={220} /></View>
      <Card>
        <Text variant="headline">App events</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
          {btn("Correct chunk", () => send("exercise_chunk_correct", undefined))}
          {btn("Missed chunk", () => send("exercise_chunk_missed", undefined))}
          {btn("Settled", () => send("activity_settled", settled(false)))}
          {btn("Milestone", () => send("activity_settled_milestone", settled(true)))}
          {btn("Listening on", () => send("recital_listening_started", undefined))}
          {btn("Listening off", () => send("recital_listening_stopped", undefined))}
          {btn("Night", () => send("time_of_day_changed", { timeOfDay: "night" }))}
          {btn("Day", () => send("time_of_day_changed", { timeOfDay: "day" }))}
        </View>
      </Card>
      {btn("Illustrations", () => setGallery(true))}
    </Screen>
  );
}
