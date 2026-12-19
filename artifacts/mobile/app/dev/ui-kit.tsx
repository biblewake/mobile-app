/**
 * Development-only gallery of the shared UI kit v2 (G3.5 Phase 1), used for
 * review screenshots against Figma. Release builds redirect to Home, so it
 * never ships as a screen. Labels here are sample text, not product copy, so
 * they are not i18n keys. Nothing here settles, rings or plays sound.
 */
import { Image } from "expo-image";
import { Redirect } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";

import {
  ActivityRow,
  AnswerFeedbackSheet,
  Badge,
  Button,
  Card,
  CelebrationLayout,
  Chip,
  ConfirmDialog,
  DialogueBubble,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  OfflineState,
  PathNode,
  ProgressBar,
  ProgressRing,
  Screen,
  ScriptureCard,
  SegmentedProgress,
  SelectionCard,
  Sheet,
  StreakPill,
  Text,
  TextField,
  Toggle,
  WeekDots,
  useTheme,
  type AnswerFeedback,
} from "@/components/ui";

const DOVE = require("@/assets/rive/fallback/dove-ready.png");
const WEEK = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
const ACTIVE = new Set(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]);

function Section({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ gap: theme.space[3] }}>
      <Text variant="title.3">{title}</Text>
      {children}
    </View>
  );
}

export default function UiKitScreen() {
  const theme = useTheme();
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [reason, setReason] = useState("mornings");
  const [toggle, setToggle] = useState(true);
  const [name, setName] = useState("");

  if (!__DEV__) return <Redirect href="/" />;

  if (celebrate) {
    return (
      <CelebrationLayout
        testID="kit-celebration"
        eyebrow="Your streak grew"
        numeral="8"
        headline="day streak!"
        body="Eight days of showing up for Scripture."
        actionLabel="Continue"
        onAction={() => setCelebrate(false)}
        secondaryLabel="Done for now"
        onSecondary={() => setCelebrate(false)}
      >
        <WeekDots variant="celebrate" dates={WEEK} activeDates={ACTIVE} today="2026-12-10" />
      </CelebrationLayout>
    );
  }

  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: theme.space[2], alignItems: "center" as const };

  return (
    <View style={{ flex: 1 }}>
      <Screen title="UI kit v2" headerRight={<StreakPill days={7} />}>
        <Text variant="callout" color="text.secondary">
          Tokens 2.0 + Figma kit. Fonts: {theme.fontsReady ? "Inter + Baloo 2" : "system fallback"}.
        </Text>

        <Section title="Buttons" testID="kit-buttons">
          <Button label="Continue" onPress={() => {}} />
          <Button label="Let Olive fly" icon="paper-plane" onPress={() => {}} />
          <View style={row}>
            <Button size="md" label="Review" onPress={() => {}} />
            <Button size="md" variant="secondary" label="Edit" onPress={() => {}} />
            <Button size="md" variant="ghost" label="Read the full verse" onPress={() => {}} />
            <Button size="md" variant="danger" label="Delete" onPress={() => {}} />
            <Button size="md" label="Disabled" disabled />
          </View>
          <View style={row}>
            <IconButton icon="close" accessibilityLabel="Close" />
            <IconButton icon="chevron-back" variant="plain" accessibilityLabel="Back" />
            <IconButton icon="ellipsis-horizontal" variant="ghost" accessibilityLabel="More" />
            <Toggle value={toggle} onValueChange={setToggle} accessibilityLabel="Weekend wake" />
            <Toggle value={false} onValueChange={() => {}} accessibilityLabel="Off sample" />
          </View>
        </Section>

        <Section title="Today in the Word" testID="kit-activity">
          <SegmentedProgress count={3} done={1} label="1 of 3" accessibilityLabel="1 of 3 done" />
          <ActivityRow state="done" icon="alarm-outline" title="Wake" subtitle="Scripture alarm · 6:30 AM" onPress={() => {}} />
          <ActivityRow state="next" icon="book-outline" title="Memorize" subtitle="John 3:16 · Rooted in the Word" meta="Continue · 3 min" onPress={() => {}} />
          <ActivityRow state="pending" icon="mic-outline" title="Confess" subtitle="My identity in Christ · 2 min" onPress={() => {}} />
        </Section>

        <Section title="Week, streak, badges" testID="kit-week">
          <WeekDots dates={WEEK} activeDates={ACTIVE} today="2026-12-10" />
          <View style={row}>
            <StreakPill days={1} />
            <Badge label="Milestone unlocked" tone="success" />
            <Badge label="Chapter 1 · Now" />
            <Badge label="Preview" tone="neutral" />
            <Badge label="New discovery" tone="reward" />
            <Badge label="2 due" tone="streak" />
          </View>
        </Section>

        <Section title="Scripture path" testID="kit-path">
          {(["done", "done", "current", "upcoming"] as const).map((state, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
              <PathNode state={state} index={i + 1} accessibilityLabel={`Step ${i + 1}, ${state}`} />
              <Text variant="headline" color={state === "upcoming" ? "text.secondary" : "text.primary"}>
                {["Psalm 119:105", "Psalm 23:1", "John 3:16", "Romans 5:8"][i]}
              </Text>
            </View>
          ))}
          <ProgressBar progress={2 / 8} accessibilityLabel="2 of 8 verses introduced" />
          <ProgressBar progress={0.6} fill="fill.brandBright" />
          <ProgressBar progress={0.7} fill="fill.streak" height={12} />
        </Section>

        <Section title="Scripture and dialogue" testID="kit-scripture">
          <ScriptureCard
            reference="John 3:16"
            aside="Phrase 1 of 3"
            text="For God so loved the world, that he gave his only born Son,"
            footnote="Recall the missing word."
          />
          <DialogueBubble text="Let's find your reason to grow!" art={<Image source={DOVE} style={{ width: 88, height: 88 }} contentFit="contain" />} />
        </Section>

        <Section title="Selection" testID="kit-selection">
          <SelectionCard icon="alarm-outline" tone="info" title="Start mornings with God" subtitle="Wake up with Scripture" selected={reason === "mornings"} onPress={() => setReason("mornings")} />
          <SelectionCard icon="book-outline" tone="purple" title="Know Scripture by heart" subtitle="Build my memory" selected={reason === "memory"} onPress={() => setReason("memory")} />
          <SelectionCard icon="mic-outline" tone="success" title="Speak the Word daily" subtitle="Practise faith confessions" selected={reason === "speak"} onPress={() => setReason("speak")} />
          <SelectionCard icon="flame-outline" tone="streak" title="Build consistency" subtitle="Make time for Scripture" selected={reason === "habit"} onPress={() => setReason("habit")} />
          <View style={row}>
            <Chip label="Wake" selected onPress={() => {}} />
            <Chip label="Memorize" onPress={() => {}} />
            <ProgressRing progress={1} accessibilityLabel="Wake done" />
            <ProgressRing progress={0.4} accessibilityLabel="Memorize 40%" />
          </View>
          <TextField label="Dove's name" placeholder="Your dove's name" value={name} onChangeText={setName} hint="You can change this later." />
        </Section>

        <Section title="Cards" testID="kit-cards">
          <Card>
            <Text variant="headline">Surface card</Text>
            <Text variant="footnote" color="text.secondary">
              Radius 16, 1 pt outline, no shadow.
            </Text>
          </Card>
          <View style={{ flexDirection: "row", gap: theme.layout.tileGap }}>
            <Card tone="bg.success" style={{ flex: 1 }}>
              <Text variant="label" color="text.success">
                Journey
              </Text>
              <Text variant="headline">Signs of hope</Text>
            </Card>
            <Card tone="bg.streak" style={{ flex: 1 }}>
              <Text variant="label" color="text.accent">
                Review
              </Text>
              <Text variant="headline">2 verses due</Text>
            </Card>
          </View>
        </Section>

        <Section title="Feedback, sheets, dialogs" testID="kit-overlays">
          <View style={row}>
            <Button size="md" label="Correct" onPress={() => setFeedback("correct")} testID="kit-show-correct" />
            <Button haptic="none" size="md" label="Close" onPress={() => setFeedback("close")} testID="kit-show-close" />
            <Button size="md" label="Try again" onPress={() => setFeedback("tryAgain")} testID="kit-show-try" />
          </View>
          <View style={row}>
            <Button size="md" variant="secondary" label="Bottom sheet" onPress={() => setSheet(true)} testID="kit-show-sheet" />
            <Button size="md" variant="secondary" label="Confirm dialog" onPress={() => setDialog(true)} testID="kit-show-dialog" />
            <Button size="md" variant="secondary" label="Celebration" onPress={() => setCelebrate(true)} testID="kit-show-celebration" />
          </View>
        </Section>

        <Section title="States" testID="kit-states">
          <Card>
            <LoadingState />
          </Card>
          <Card>
            <OfflineState onRetry={() => {}} />
          </Card>
          <Card>
            <ErrorState onRetry={() => {}} />
          </Card>
          <Card>
            <EmptyState icon="book-outline" title="No verses yet" body="Your first passage is waiting." actionLabel="Open Memorize" onAction={() => {}} />
          </Card>
        </Section>
      </Screen>

      {feedback ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <AnswerFeedbackSheet
            testID="kit-feedback"
            state={feedback}
            correction={feedback === "correct" ? undefined : "The correct word is loved."}
            art={<Image source={DOVE} style={{ width: 48, height: 48 }} contentFit="contain" />}
            actionLabel={feedback === "correct" ? "Next phrase" : "Try again"}
            onAction={() => setFeedback(null)}
            secondaryLabel="Read the full verse"
            onSecondary={() => setFeedback(null)}
          />
        </View>
      ) : null}

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Bottom sheet" closeLabel="Close">
        <Text variant="body" color="text.secondary">
          Springs up from the bottom; hidden while an alarm rings (AlarmSafeModal).
        </Text>
        <Button label="Done" onPress={() => setSheet(false)} />
      </Sheet>
      <ConfirmDialog
        visible={dialog}
        title="Discard your changes?"
        message="Your alarm won't be saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => setDialog(false)}
        onCancel={() => setDialog(false)}
        testID="kit-dialog"
      />
    </View>
  );
}
