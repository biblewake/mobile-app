import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Linking, Platform, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Button, Card, IconButton, Screen, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { nativeAlarm, alarmBridgeKind } from "@/features/alarm";
import { Companion } from "@/features/companion";
import { useServerHomeState } from "@/features/home/useServerHome";
import { localized, useCurrentBundle } from "@/features/learn/content";
import { pendingSettlements, subscribeSettlement } from "@/features/settlement";
import { alarmsHomeView } from "@/lib/alarm/alarmsHome";
import { notificationPermissionResult } from "@/lib/analytics/accountEvents";
import { reminderAction, type Journey } from "@/lib/onboarding/journey";
import { requestNotificationPermission } from "./permissions";

type Action = () => void;
export function ChapterBar({ back }: { back?: Action }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      {back ? (
        <IconButton
          icon="chevron-back"
          variant="outlined"
          accessibilityLabel={t("onboarding.back")}
          onPress={back}
        />
      ) : null}
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <View
              key={i}
              style={{ flex: 1, height: 8, borderRadius: 5, backgroundColor: colors["fill.brand"] }}
            />
          ))}
        </View>
        <Text variant="label" color="text.secondary">
          {t("makeYours.chapter")}
        </Text>
      </View>
    </View>
  );
}

function Art({ clock = false, small = false }: { clock?: boolean; small?: boolean }) {
  const { colors } = useTheme();
  const size = Math.max(124, Math.min(useWindowDimensions().width - 90, small ? 224 : 272));
  return (
    <View
      style={{
        alignSelf: "center",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: colors[clock ? "fill.milestonePast" : "bg.info"],
      }}
    >
      {!clock && (
        <View
          style={{
            position: "absolute",
            width: size * 0.76,
            height: size * 0.76,
            borderRadius: size,
            backgroundColor: colors["fill.reward"],
          }}
        />
      )}
      <Companion pose={clock ? "standing" : "wingsOpen"} expression="happy" size={size * 0.91} />
      <Ionicons
        name="star"
        size={24}
        style={{ position: "absolute", top: 6, left: 0 }}
        color={colors["fill.streak"]}
      />
      <Ionicons
        name="star"
        size={18}
        style={{ position: "absolute", top: 32, right: 0 }}
        color={colors["fill.streak"]}
      />
      {clock && (
        <Ionicons
          name="alarm"
          size={72}
          color={colors["fill.brand"]}
          style={{ position: "absolute", right: 0, bottom: 10 }}
        />
      )}
    </View>
  );
}

export function Commitment({ next, back }: { next: (page: number, skip?: boolean) => void; back: Action }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [confirmed, setConfirmed] = useState(false);
  const [holding, setHolding] = useState(false);
  const confirm = () => setConfirmed(true);
  return (
    <Screen
      testID="onboarding-commitment"
      footer={
        <View style={{ gap: 6 }}>
          <Button
            label={t(confirmed ? "actions.continue" : "makeYours.tap")}
            onPress={confirmed ? () => next(26) : confirm}
          />
          {!confirmed && (
            <Button variant="ghost" label={t("makeYours.skip")} onPress={() => next(26, true)} />
          )}
        </View>
      }
    >
      <ChapterBar back={back} />
      <Text variant="display.headline" align="center">
        {t(confirmed ? "makeYours.confirmed" : "makeYours.commitTitle")}
      </Text>
      <Text align="center" color="text.secondary">
        {t(confirmed ? "makeYours.encourage" : "makeYours.commitBody")}
      </Text>
      {confirmed && <Art small />}
      <Card tone={confirmed ? "bg.success" : "bg.info"}>
        <Text variant="title.1" align="center">
          {t("makeYours.promise")}
        </Text>
        <Text align="center" color="text.secondary">
          {t("makeYours.small")}
        </Text>
      </Card>
      {!confirmed && (
        <View style={{ gap: 10, alignItems: "center" }}>
          <Pressable
            testID="onboarding-symbolic-hold"
            accessibilityRole="button"
            accessibilityLabel={t("makeYours.hold")}
            delayLongPress={1500}
            onLongPress={confirm}
            onPressIn={() => setHolding(true)}
            onPressOut={() => setHolding(false)}
            style={{
              height: 196,
              width: 196,
              borderRadius: 98,
              borderWidth: 18,
              borderColor: colors[holding ? "fill.successTrack" : "bg.info"],
              backgroundColor: colors[holding ? "fill.toggleOn" : "fill.brand"],
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Ionicons name="finger-print" size={72} color={colors["text.onBrand"]} />
          </Pressable>
          <Text variant="headline" color="text.link">
            {t("makeYours.hold")}
          </Text>
          <Text variant="footnote" align="center" color="text.secondary">
            {t("makeYours.symbol")}
          </Text>
        </View>
      )}
    </Screen>
  );
}

export function Reminders({ next, back }: { next: (page: number, skip?: boolean) => void; back: Action }) {
  const { t } = useTranslation();
  const [state, setState] = useState<ReturnType<typeof reminderAction> | "loading" | "error">("loading");
  const generation = useRef(0);
  const read = useCallback(async () => {
    const id = ++generation.current;
    if (Platform.OS === "web") {
      setState("unsupported");
      return;
    }
    try {
      const permission = await Notifications.getPermissionsAsync();
      if (id === generation.current)
        setState(
          reminderAction(
            Platform.OS,
            notificationPermissionResult(permission) ?? "not_asked",
            permission.canAskAgain,
          ),
        );
    } catch {
      if (id === generation.current) setState("error");
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void read();
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active") void read();
      });
      return () => {
        generation.current++;
        sub.remove();
      };
    }, [read]),
  );
  const done = state === "enabled" || state === "unsupported";
  const proceed = async () => {
    if (done) {
      next(27);
      return;
    }
    if (state === "settings") {
      await Linking.openSettings().catch(() => setState("error"));
      return;
    }
    if (state === "request") {
      setState("loading");
      await requestNotificationPermission();
    }
    await read();
  };
  return (
    <Screen
      testID="onboarding-reminders"
      footer={
        <View style={{ gap: 4 }}>
          <Button
            loading={state === "loading"}
            label={t(
              done
                ? "actions.continue"
                : state === "settings"
                  ? "makeYours.settings"
                  : state === "error"
                    ? "actions.tryAgain"
                    : "makeYours.allow",
            )}
            onPress={() => void proceed()}
          />
          {!done && <Button variant="ghost" label={t("makeYours.later")} onPress={() => next(27, true)} />}
        </View>
      }
    >
      <ChapterBar back={back} />
      <Art clock />
      <Text variant="display.headline" align="center">
        {t("makeYours.notify")}
      </Text>
      <Text align="center" color="text.secondary">
        {t("makeYours.notifyBody")}
      </Text>
      <Card tone="bg.success">
        <Text variant="headline" color="text.success">
          {t(state === "enabled" ? "makeYours.enabled" : "makeYours.optional")}
        </Text>
        <Text>
          {t(
            state === "unsupported"
              ? "makeYours.unsupported"
              : state === "settings"
                ? "makeYours.blocked"
                : state === "error"
                  ? "makeYours.unavailable"
                  : "makeYours.optionalBody",
          )}
        </Text>
      </Card>
    </Screen>
  );
}

function Row({
  icon,
  title,
  detail,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  detail: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View
        style={{
          width: 42,
          height: 42,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors["bg.info"],
        }}
      >
        <Ionicons name={icon} size={23} color={colors["text.link"]} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="headline">{title}</Text>
        <Text variant="footnote" color="text.secondary">
          {detail}
        </Text>
      </View>
    </View>
  );
}

export function Plan({
  journey,
  preview,
  open,
  busy,
  failed,
  returning,
}: {
  journey: Journey;
  preview: Action;
  open: Action;
  busy: boolean;
  failed: boolean;
  returning: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { alarms, isLoaded, alarmsFetchError, alarmKitConfigureError } = useAlarms();
  const { home, status, retry } = useServerHomeState();
  const bundle = useCurrentBundle();
  const [sync, setSync] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const handoff = journey.page === 29;
  useEffect(() => {
    let live = true;
    const check = () =>
      void pendingSettlements()
        .then((list) => {
          if (live)
            setSync(
              list.some((entry) => entry.activityType === "lesson" || entry.activityType === "confession"),
            );
        })
        .catch(() => {});
    check();
    const off = subscribeSettlement(check);
    return () => {
      live = false;
      off();
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      let revision = 0;
      const check = async (token: number) => {
        const platform = Platform.OS;
        if (
          !journey.alarmId ||
          !isLoaded ||
          alarmsFetchError ||
          alarmKitConfigureError ||
          (platform !== "ios" && platform !== "android")
        )
          return;
        const bridge = await alarmBridgeKind();
        if (bridge !== "ios-alarmkit" && bridge !== "android-contract") return;
        const [scheduled, permission] = await Promise.all([
          nativeAlarm.list(),
          nativeAlarm.getPermissionStatus(),
        ]);
        const view = alarmsHomeView({
          alarms: alarms.filter((a) => a.id === journey.alarmId),
          loaded: true,
          engine: "available",
          platform,
          scheduled,
          configureError: false,
          fetchError: false,
          permissionIssue: !permission.canRing,
          now: Date.now(),
        });
        if (live && token === revision)
          setAt(
            view.kind === "list" && view.hero.kind === "next" && view.hero.confirmed ? view.hero.atMs : null,
          );
      };
      const refresh = () => {
        setAt(null);
        void check(++revision).catch(() => {});
      };
      refresh();
      const listener = AppState.addEventListener("change", (s) => {
        if (s === "active") refresh();
      });
      const timer = setInterval(refresh, 60000);
      return () => {
        live = false;
        clearInterval(timer);
        listener.remove();
      };
    }, [alarms, journey.alarmId, isLoaded, alarmsFetchError, alarmKitConfigureError]),
  );
  const alarm = alarms.find((a) => a.id === journey.alarmId);
  const time = at
    ? new Date(at).toLocaleString(i18n.language, { weekday: "short", hour: "numeric", minute: "2-digit" })
    : null;
  const done = [
    home?.today.memorize ? t("makeYours.lesson") : null,
    home?.today.confess ? t("makeYours.confess") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Screen
      testID={handoff ? "onboarding-handoff" : "onboarding-plan"}
      footer={
        <View style={{ gap: 6 }}>
          <Button
            label={t(failed ? "actions.tryAgain" : handoff ? "makeYours.home" : "makeYours.begin")}
            loading={busy}
            onPress={open}
          />
          {!handoff && (
            <Button variant="ghost" disabled={busy} label={t("makeYours.preview")} onPress={preview} />
          )}
        </View>
      }
    >
      <Text align="center" variant="label" color="text.link">
        {t(handoff ? "makeYours.day" : "makeYours.journey")}
      </Text>
      <Art small={handoff} />
      <Text align="center" variant="display.headline">
        {t(handoff ? "makeYours.see" : "makeYours.ready")}
      </Text>
      <Text align="center" color="text.secondary">
        {t("makeYours.next")}
      </Text>
      <Card>
        <View style={{ gap: 16 }}>
          <Row
            icon="book-outline"
            title={localized(bundle.pathway.title, i18n.language)}
            detail={t("makeYours.path")}
          />
          <Row
            icon="alarm-outline"
            title={time ?? t(journey.alarmId || returning ? "makeYours.morning" : "makeYours.noAlarm")}
            detail={
              returning
                ? t("makeYours.kept")
                : time && alarm
                  ? [
                      t("makeYours.scheduled"),
                      alarm.verseRef,
                      t(alarm.verseMode === "declare" ? "makeYours.declare" : "makeYours.memory"),
                    ].join(" · ")
                  : t(journey.alarmId ? "makeYours.unconfirmed" : "makeYours.noAlarmBody")
            }
          />
          <Row
            icon="flame-outline"
            title={t("makeYours.progress")}
            detail={
              done ||
              t(
                sync
                  ? "makeYours.sync"
                  : home
                    ? "makeYours.empty"
                    : status === "loading"
                      ? "makeYours.loading"
                      : "makeYours.unknown",
              )
            }
          />
          {sync && !!done && <Text>{t("makeYours.sync")}</Text>}
          {status === "unavailable" && (
            <Button variant="ghost" label={t("actions.tryAgain")} onPress={retry} />
          )}
        </View>
      </Card>
      {failed && (
        <Text color="text.retry" accessibilityLiveRegion="polite">
          {t("makeYours.failed")}
        </Text>
      )}
    </Screen>
  );
}
