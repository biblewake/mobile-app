/**
 * Development-only companion playground (BW-G2-06): the Home scene with the
 * whole flight loop running on an in-memory fake of the server's flight rules
 * (features/companion/devFlightFake), and buttons for the contract's app
 * events. Release builds redirect to Home. Labels are sample text for review,
 * not product copy, so they are not i18n keys. No sound.
 */
import { Redirect } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { View } from "react-native";

import { Button, Card, Screen, Text, useTheme } from "@/components/ui";
import {
  CompanionScene,
  IntroFlightStep,
  MeetCompanionStep,
  setCompanionSources,
  useCompanionEvents,
  useFlight,
} from "@/features/companion";
import { resetCompanionStore, refreshHomeState } from "@/features/companion/companionStore";
import { createDevFlightFake } from "@/features/companion/devFlightFake";
import { IllustrationGallery } from "@/components/dev/IllustrationGallery";
import { newActivitySessionId } from "@/features/companion/sources";
import type { ActivitySessionId } from "@/lib/contracts/ids";

export default function CompanionPlayground() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Playground />;
}

function Playground() {
  const theme = useTheme();
  const fake = useMemo(() => createDevFlightFake({ standardMinutes: 1 }), []);
  const { send } = useCompanionEvents();
  const flight = useFlight();
  const [mode, setMode] = useState<"home" | "meet" | "intro" | "gallery">("home");
  const [arrived, setArrived] = useState(false);

  useEffect(() => {
    resetCompanionStore();
    setCompanionSources({ settleAdventureStep: fake.settleAdventureStep, loadHomeState: fake.loadHomeState });
    void refreshHomeState();
    return () => setCompanionSources();
  }, [fake]);

  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: theme.space[2] };
  const btn = (label: string, onPress: () => void) => (
    <Button key={label} label={label} size="md" variant="secondary" onPress={onPress} />
  );
  const settled = (milestone: boolean) => ({ activitySessionId: newActivitySessionId() as ActivitySessionId, milestone });

  if (mode === "intro") {
    return (
      <IntroFlightStep
        name="Pip"
        onDone={() => {
          setMode("home");
          void refreshHomeState();
        }}
      />
    );
  }
  if (mode === "gallery") {
    return (
      <Screen title="Illustrations">
        <Button haptic="none" label="Back" variant="secondary" size="md" onPress={() => setMode("home")} />
        <IllustrationGallery />
      </Screen>
    );
  }
  if (mode === "meet") {
    return (
      <Screen
        title="Meet (onboarding)"
        footer={<Button label={arrived ? "Continue" : "Arriving…"} disabled={!arrived} onPress={() => setMode("home")} />}
      >
        <MeetCompanionStep onDone={() => setArrived(true)} testID="meet-scene" />
      </Screen>
    );
  }

  return (
    <Screen title="Companion">
      <CompanionScene testID="home-scene" height={300} name="Pip" />

      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="headline">Onboarding steps</Text>
          <View style={row}>
            {btn("Meet step", () => {
              setArrived(false);
              setMode("meet");
            })}
            {btn("Intro flight step", () => setMode("intro"))}
            {btn("Illustration gallery", () => setMode("gallery"))}
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="headline">Flight (fake server) · chip: {flight.chip?.kind ?? "none"}</Text>
          <View style={row}>
            {btn("+20 readiness", () => {
              fake.addEnergy(20);
              void refreshHomeState();
            })}
            {btn("New day", () => {
              fake.newDay();
              void refreshHomeState();
            })}
            {btn("Claim (return screen)", () => void flight.claim().then(() => refreshHomeState()))}
            {btn("Reset", () => {
              fake.reset();
              resetCompanionStore();
              void refreshHomeState();
            })}
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="headline">App events</Text>
          <View style={row}>
            {btn("Meet (arrive)", () => send("companion_meet_shown", undefined))}
            {btn("Greet", () => send("first_home_today", undefined))}
            {btn("Correct chunk", () => send("exercise_chunk_correct", undefined))}
            {btn("Missed chunk", () => send("exercise_chunk_missed", undefined))}
            {btn("Settled", () => send("activity_settled", settled(false)))}
            {btn("Milestone", () => send("activity_settled_milestone", settled(true)))}
            {btn("Listening on", () => send("recital_listening_started", undefined))}
            {btn("Listening off", () => send("recital_listening_stopped", undefined))}
            {btn("Alarm ringing", () => send("alarm_ringing_shown", undefined))}
            {btn("Alarm stopped", () => send("alarm_stopped", undefined))}
            {btn("Night", () => send("time_of_day_changed", { timeOfDay: "night" }))}
            {btn("Morning", () => send("time_of_day_changed", { timeOfDay: "morning" }))}
            {btn("Evening", () => send("time_of_day_changed", { timeOfDay: "evening" }))}
            {btn("Day", () => send("time_of_day_changed", { timeOfDay: "day" }))}
          </View>
        </View>
      </Card>
    </Screen>
  );
}
