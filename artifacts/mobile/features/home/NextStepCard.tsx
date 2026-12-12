/**
 * Home's one Next Step card (DESIGN_DIRECTION §4.1): always present, one
 * suggestion, chosen by `chooseNextStep` (lib/home/nextStep.ts). A
 * permission problem that would stop an alarm shows as the existing alarm
 * permission card, which opens its sheet.
 */
import { useRouter, type Href } from "expo-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Pill, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { useFlight } from "@/features/companion";
import { currentBundle, orderedPassages, usePassageRef } from "@/features/learn/content";
import { useLearnProgress } from "@/features/learn/progress";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { chooseNextStep, type NextStep } from "@/lib/home/nextStep";

import { AlarmPermissionBanner, useAlarmPermissionIssue } from "./AlarmPermissionBanner";
import { formatAlarmTime } from "./nextAlarm";
import { useChosenPillars } from "./pillars";

export function NextStepCard({
  name,
  scriptureDoneToday,
  confessedToday,
}: {
  name: string;
  scriptureDoneToday: boolean | null;
  /** `HomeState.today.confess`, or null before the server state loads. */
  confessedToday: boolean | null;
}) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const flight = useFlight();
  const { alarms, getNextAlarm } = useAlarms();
  const permissionIssue = useAlarmPermissionIssue();
  const pillars = useChosenPillars();
  const refOf = usePassageRef();

  const bundle = currentBundle();
  const done = useLearnProgress(bundle.unit.path);
  const passage = useMemo(() => orderedPassages(bundle).find((p) => !done.has(p.slug)) ?? orderedPassages(bundle)[0], [bundle, done]);
  // The verse to confess: the furthest one the user has learned (once today's lesson is done the
  // path moves on, so "the next passage" would be tomorrow's), else today's passage.
  const confessPassage = useMemo(
    () => [...orderedPassages(bundle)].reverse().find((p) => done.has(p.slug)) ?? passage,
    [bundle, done, passage],
  );
  const nextAlarm = getNextAlarm();

  const step: NextStep = chooseNextStep({
    alarmPermissionIssue: permissionIssue,
    wantsWake: pillars === null || pillars.includes("wake"),
    wantsConfess: pillars === null || pillars.includes("confess"),
    hasAlarm: alarms.length > 0,
    scriptureDoneToday,
    confessedToday,
    flight: flight.chip?.kind ?? null,
    localHour: new Date().getHours(),
  });

  if (step.kind === "fixAlarmPermission") return <AlarmPermissionBanner />;

  const go = (href: string) => router.push(href as Href);
  const content: { eyebrow: string; title: string; body: string; action: string; icon: "alarm" | "book" | "chatbubble-ellipses" | "paper-plane" | "gift" | "moon" | "map"; onPress: () => void; loading?: boolean } =
    step.kind === "setAlarm"
      ? {
          eyebrow: t("home.nextStep.eyebrow.wake"),
          title: t("home.nextStep.setAlarm.title"),
          body: t("home.nextStep.setAlarm.body"),
          action: t("home.nextStep.setAlarm.action"),
          icon: "alarm",
          onPress: () => go(hrefForScreen("alarms.new", {})),
        }
      : step.kind === "todayPassage"
        ? {
            eyebrow: t("home.nextStep.eyebrow.today"),
            title: refOf(passage.ref),
            body: t("home.nextStep.todayPassage.body"),
            action: t("home.nextStep.todayPassage.action"),
            icon: "book",
            onPress: () => go(hrefForScreen("activity.lesson", { pathway: bundle.pathway.slug, unit: bundle.unit.slug, passage: passage.slug })),
          }
        : step.kind === "confessToday"
          ? {
              eyebrow: t("home.nextStep.eyebrow.confess"),
              title: t("home.nextStep.confessToday.title", { ref: refOf(confessPassage.ref) }),
              body: t("home.nextStep.confessToday.body"),
              action: t("home.nextStep.confessToday.action"),
              icon: "chatbubble-ellipses",
              onPress: () => go(hrefForScreen("activity.confession", { confession: confessPassage.slug })),
            }
        : step.kind === "flightBack"
          ? {
              eyebrow: t("home.nextStep.eyebrow.dove"),
              title: t("home.nextStep.flightBack.title", { name }),
              body: t("home.nextStep.flightBack.body", { name }),
              action: t("home.nextStep.flightBack.action"),
              icon: "gift",
              onPress: () => go(hrefForScreen("adventure.return", {})),
            }
          : step.kind === "flightReady"
            ? {
                eyebrow: t("home.nextStep.eyebrow.dove"),
                title: t("home.nextStep.flightReady.title", { name }),
                body: t("home.nextStep.flightReady.body"),
                action: t("home.nextStep.flightReady.action", { name }),
                icon: "paper-plane",
                onPress: () => void flight.start(),
                loading: flight.isPending,
              }
            : step.kind === "eveningCheck"
              ? {
                  eyebrow: t("home.nextStep.eyebrow.evening"),
                  title: t("home.nextStep.eveningCheck.title"),
                  body: nextAlarm
                    ? t("home.nextStep.eveningCheck.body", { time: formatAlarmTime(nextAlarm, i18n.language) })
                    : t("home.nextStep.eveningCheck.bodyNone"),
                  action: t("home.nextStep.eveningCheck.action"),
                  icon: "moon",
                  onPress: () => go(hrefForScreen("tabs.alarms", {})),
                }
              : {
                  eyebrow: t("home.nextStep.eyebrow.done"),
                  title: t("home.nextStep.keepGoing.title"),
                  body: t("home.nextStep.keepGoing.body"),
                  action: t("home.nextStep.keepGoing.action"),
                  icon: "map",
                  onPress: () => go(hrefForScreen("tabs.memorize", {})),
                };

  return (
    <Card testID="home-next-step">
      <View style={{ gap: theme.space[3] }}>
        <Pill tone="brand" label={content.eyebrow} />
        <View style={{ gap: theme.space[1] }}>
          <Text variant="title.2" accessibilityRole="header">
            {content.title}
          </Text>
          <Text variant="body" color="text.secondary">
            {content.body}
          </Text>
        </View>
        <Button testID={`home-next-step-${step.kind}`} icon={content.icon} label={content.action} onPress={content.onPress} loading={content.loading} disabled={content.loading} />
      </View>
    </Card>
  );
}
