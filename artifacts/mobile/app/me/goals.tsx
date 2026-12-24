/**
 * Goals (`me.goals`; Settings B03, B04, B06): the weekly verse goal and which activities Home shows.
 * `?panel=weekly` and `?panel=routine` open one of them directly.
 *
 * The weekly goal lives on the server and counts first masteries (settlement 1.9.0). The routine is
 * a preference on this device. Neither changes the streak: one activity makes a day count.
 */
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, ErrorState, IconButton, LoadingState, Screen, SelectionCard, Text, Toggle, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { editChosenPillars, useChosenPillars } from "@/features/home/pillars";
import { useServerHomeState } from "@/features/home/useServerHome";
import { saveWeeklyVerseGoal } from "@/features/home/weeklyGoal";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { WEEKLY_VERSE_GOALS, type WeeklyGoal, type WeeklyVerseGoal } from "@/lib/contracts/reward-settlement";
import { GOAL_PILLARS, toggleGoal, type GoalPillar } from "@/lib/home/goals";
import { readWeeklyGoal } from "@/lib/home/weeklyGoal";

type Panel = "weekly" | "routine";

export default function GoalsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ panel?: string }>();
  // Opened directly (from Home's weekly card): back leaves. Opened from the list: back returns to it.
  const [direct] = useState(params.panel === "weekly" || params.panel === "routine");
  const [panel, setPanel] = useState<Panel | null>(direct ? (params.panel as Panel) : null);
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/" as Href));
  const back = () => (panel && !direct ? setPanel(null) : leave());
  const server = useServerHomeState();
  const weekly = readWeeklyGoal(server.home?.weeklyGoal);
  const chosen = useChosenPillars();
  const routine = GOAL_PILLARS.filter((p) => !chosen?.length || chosen.includes(p));

  if (panel === "weekly") return <WeeklyPanel server={server} weekly={weekly} back={back} />;
  if (panel === "routine") return <RoutinePanel key={routine.join()} routine={routine} back={back} />;
  return <GoalsList server={server} weekly={weekly} routine={routine} open={setPanel} back={back} />;
}

type Server = ReturnType<typeof useServerHomeState>;

function Header({ title, subtitle, back }: { title: string; subtitle: string; back: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton icon="chevron-back" accessibilityLabel={t("goals.back")} onPress={back} />
        <Text variant="title.1" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      </View>
      <Text color="text.secondary">{subtitle}</Text>
    </View>
  );
}

function Note({ title, body, tone }: { title: string; body: string; tone: "bg.info" | "bg.success" }) {
  return (
    <Card tone={tone} style={{ marginTop: 12 }}>
      <View style={{ gap: 4 }}>
        <Text variant="headline">{title}</Text>
        <Text>{body}</Text>
      </View>
    </Card>
  );
}

/** Loading, signed out and offline, for anything that needs the server's Home state. */
function ServerNotice({ server }: { server: Server }) {
  const { t } = useTranslation();
  const router = useRouter();
  if (server.status === "loading") return <LoadingState />;
  if (server.status === "unavailable") return <ErrorState body={t("goals.weekly.unavailable")} onRetry={server.retry} />;
  if (server.status !== "signedOut") return null;
  return (
    <Card>
      <View style={{ gap: 12 }}>
        <Text>{t("goals.weekly.signedOut")}</Text>
        <Button variant="secondary" label={t("goals.weekly.account")} onPress={() => router.push(hrefForScreen("me.hub", {}) as Href)} />
      </View>
    </Card>
  );
}

function GoalsList({ server, weekly, routine, open, back }: { server: Server; weekly: WeeklyGoal | null; routine: readonly GoalPillar[]; open: (p: Panel) => void; back: () => void }) {
  const { t } = useTranslation();
  const names = routine.map((p) => t(`goals.routine.${p}.title`)).join(" · ");
  return (
    <Screen testID="goals">
      <Header title={t("goals.title")} subtitle={t("goals.subtitle")} back={back} />
      {weekly ? (
        <LinkRow testID="goals-weekly" title={t("goals.weekly.title")} onPress={() => open("weekly")}
          body={weekly.goal === null ? t("goals.weekly.none") : t("goals.weekly.progress", { done: weekly.masteredThisWeek, count: weekly.goal })} />
      ) : (
        <ServerNotice server={server} />
      )}
      <LinkRow testID="goals-routine" title={t("goals.routine.title")} body={names} onPress={() => open("routine")} />
      <Note tone="bg.success" title={t("goals.enough.title")} body={t("goals.enough.body")} />
    </Screen>
  );
}

function LinkRow({ title, body, onPress, testID }: { title: string; body: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${title}, ${body}`} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors["border.subtle"], backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.88 : 1 })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{title}</Text>
        <Text variant="footnote" color="text.secondary">{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.colors["text.secondary"]} />
    </Pressable>
  );
}

function WeeklyPanel({ server, weekly, back }: { server: Server; weekly: WeeklyGoal | null; back: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [picked, setPicked] = useState<WeeklyVerseGoal | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  /** Set only from the server's reply. */
  const [saved, setSaved] = useState<WeeklyVerseGoal | null>(null);
  const goal = picked ?? weekly?.goal ?? null;
  const save = async () => {
    if (goal === null || state === "saving") return;
    setState("saving");
    const confirmed = await saveWeeklyVerseGoal(goal);
    setState(confirmed ? "idle" : "failed");
    if (confirmed) setSaved(confirmed.goal);
  };

  if (saved !== null) {
    return (
      <Screen testID="goals-weekly-saved" footer={<Button label={t("goals.weekly.finish")} onPress={back} />}>
        <Header title={t("goals.weekly.title")} subtitle={t("goals.weekly.set")} back={back} />
        <Card tone="bg.success">
          <View accessible accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 14, paddingVertical: 32 }}>
            <Ionicons name="checkmark-sharp" size={44} color={theme.colors["text.success"]} />
            <Text variant="title.2" align="center">{t("goals.weekly.aWeek", { count: saved })}</Text>
            <Text align="center" color="text.secondary">{t("goals.weekly.sameReviews")}</Text>
          </View>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen
      testID="goals-weekly-panel"
      footer={weekly ? <Button label={t("goals.weekly.save")} loading={state === "saving"} disabled={goal === null || goal === weekly.goal} onPress={() => void save()} /> : undefined}
    >
      <Header title={t("goals.weekly.title")} subtitle={t("goals.weekly.subtitle")} back={back} />
      {weekly ? (
        <>
          <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
            {WEEKLY_VERSE_GOALS.map((n) => (
              <SelectionCard key={n} testID={`goal-${n}`} title={t("goals.weekly.option", { count: n })} subtitle={t(`goals.weekly.pace.${n}`)} selected={goal === n}
                onPress={() => {
                  if (state === "saving") return;
                  setState("idle");
                  setPicked(n);
                }} style={{ minHeight: 68, paddingHorizontal: 16 }} />
            ))}
          </View>
          {state === "failed" ? <Text accessibilityLiveRegion="polite" color="text.retry">{t("goals.failed")}</Text> : null}
          <Text variant="callout" color="text.secondary">{t("goals.weekly.thisWeek", { count: weekly.masteredThisWeek })}</Text>
          <Note tone="bg.info" title={t("goals.weekly.note.title")} body={t("goals.weekly.note.body")} />
        </>
      ) : server.home ? (
        <ErrorState body={t("goals.weekly.unavailable")} onRetry={server.retry} />
      ) : (
        <ServerNotice server={server} />
      )}
    </Screen>
  );
}

function RoutinePanel({ routine, back }: { routine: readonly GoalPillar[]; back: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [selection, setSelection] = useState<GoalPillar[]>([...routine]);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const save = async () => {
    if (!selection.length || state === "saving") return;
    setState("saving");
    if (await editChosenPillars(selection)) return back();
    setState("failed");
  };
  return (
    <Screen testID="goals-routine-panel" footer={<Button label={t("goals.routine.save")} loading={state === "saving"} disabled={!selection.length} onPress={() => void save()} />}>
      <Header title={t("goals.routine.title")} subtitle={t("goals.routine.subtitle")} back={back} />
      {GOAL_PILLARS.map((p) => (
        <View key={p} style={{ minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors["border.subtle"], backgroundColor: theme.colors["bg.surface"] }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline">{t(`goals.routine.${p}.title`)}</Text>
            <Text variant="footnote" color="text.secondary">{t(`goals.routine.${p}.body`)}</Text>
          </View>
          <Toggle testID={`routine-${p}`} accessibilityLabel={t(`goals.routine.${p}.title`)} value={selection.includes(p)}
            onValueChange={() => {
              setState("idle");
              setSelection((now) => toggleGoal(now, p));
            }} />
        </View>
      ))}
      {!selection.length ? <Text accessibilityLiveRegion="polite" color="text.retry">{t("goals.routine.atLeastOne")}</Text> : null}
      {state === "failed" ? <Text accessibilityLiveRegion="polite" color="text.retry">{t("goals.failed")}</Text> : null}
      <Note tone="bg.success" title={t("goals.enough.title")} body={t("goals.enough.body")} />
      <Text variant="footnote" color="text.secondary">{t("goals.routine.alarms")}</Text>
    </Screen>
  );
}
