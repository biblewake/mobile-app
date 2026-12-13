import { Ionicons } from "@expo/vector-icons";
import { getRecordingPermissionsAsync } from "expo-audio";
import { Camera } from "expo-camera";
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
  type Href,
} from "expo-router";
import React, { useCallback, useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Linking, Platform, View } from "react-native";

import {
  Button,
  Card,
  IconButton,
  LoadingState,
  Screen,
  Text,
  useTheme,
} from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { nativeAlarm, alarmBridgeKind } from "@/features/alarm";
import { Companion } from "@/features/companion";
import {
  getAlarmSession,
  useAlarmSession,
} from "@/features/shell/alarmSession";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { access, alarmCheckup, type Checkup } from "@/lib/alarm/checkup";
import { openAndroidFullScreenSettings } from "@/lib/androidAlarmPermissions";
import { requestBatteryOptimizationExemption } from "@/lib/batteryOptimization";

const platform =
  Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : "web";

async function bounded<T>(task: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Device check timed out")),
          5000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function read<T>(task: () => Promise<T>): Promise<T | null> {
  try {
    return await bounded(task);
  } catch {
    return null;
  }
}

// No permission prompts, alarm playback or scheduling during a check.
async function inspectDevice() {
  if (platform === "web")
    return {
      now: Date.now(),
      bridge: null,
      permissions: null,
      scheduled: null,
      mic: null,
      camera: null,
    };
  const [bridge, permissions, scheduled, mic, camera] = await Promise.all([
    read(alarmBridgeKind),
    read(() => nativeAlarm.getPermissionStatus()),
    read(() => nativeAlarm.list()),
    read(() => getRecordingPermissionsAsync()),
    read(() => Camera.getCameraPermissionsAsync()),
  ]);
  return { now: Date.now(), bridge, permissions, scheduled, mic, camera };
}

function useChecks() {
  const [device, setDevice] = useState<Awaited<
    ReturnType<typeof inspectDevice>
  > | null>(null);
  const [tick, refresh] = React.useReducer((n: number) => n + 1, 0);
  const active = useRef(0);
  useFocusEffect(
    useCallback(() => {
      active.current++;
      let current = true;
      setDevice(null);
      void inspectDevice().then((value) => {
        if (current) setDevice(value);
      });
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active") refresh();
      });
      return () => {
        active.current++;
        current = false;
        sub.remove();
      };
    }, [tick]),
  );
  return { device, refresh, active };
}

export default function AlarmHelp() {
  const router = useRouter();
  const { testFinished } = useLocalSearchParams<{ testFinished?: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const {
    alarms,
    isLoaded,
    alarmsFetchError,
    retryLoadAlarms,
    alarmKitConfigureError,
  } = useAlarms();
  const { device, refresh, active } = useChecks();
  const { flow } = useAlarmSession();
  const [message, setMessage] = useState<"busy" | "error" | null>(null);
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null);
  const [launching, setLaunching] = useState(false);
  const lock = useRef(false);
  const returning = testFinished === "1";
  const openAlarms = () =>
    router.navigate(hrefForScreen("tabs.alarms", {}) as Href);
  const back = () => (router.canGoBack() ? router.back() : openAlarms());
  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      <IconButton
        icon="chevron-back"
        accessibilityLabel={t("journey.back")}
        onPress={back}
      />
      <Text variant="title.2" accessibilityRole="header" style={{ flex: 1 }}>
        {t("nav.me.alarmHelp")}
      </Text>
    </View>
  );
  if (!device || !isLoaded)
    return (
      <Screen inTabs>
        {header}
        <LoadingState />
      </Screen>
    );
  const input: Checkup = {
    platform,
    ...device,
    alarms,
    fetchError: alarmsFetchError,
    configureError: alarmKitConfigureError,
  };
  const { blocked, schedule, permission, native, testId } = alarmCheckup(input);
  const permissions = device.permissions;
  const older =
    platform === "ios" && parseInt(String(Platform.Version), 10) < 26;
  const open = (action: () => Promise<unknown>) => {
    setMessage(null);
    void action().catch(() => setMessage("error"));
  };
  const settings = () => open(() => Linking.openSettings());
  const runTest = async () => {
    if (
      lock.current ||
      !testId ||
      platform === "web" ||
      getAlarmSession().flow !== "none"
    )
      return;
    lock.current = true;
    setLaunching(true);
    setMessage(null);
    try {
      const generation = active.current;
      const ringing = await bounded(() => nativeAlarm.getRinging());
      if (generation !== active.current || AppState.currentState !== "active")
        return;
      if (getAlarmSession().flow !== "none" || ringing) {
        setMessage("busy");
        return;
      }
      setAnswer(null);
      router.push({
        pathname: "/alarm/ringing",
        params: { alarmId: testId, isTest: "true", fromHelp: "1" },
      });
    } catch {
      setMessage("error");
    } finally {
      lock.current = false;
      setLaunching(false);
    }
  };
  function row(
    title: string,
    detail: string,
    onPress: () => void,
    tone: "allowed" | "blocked" | "unknown" = "unknown",
  ) {
    const ok = tone === "allowed",
      bad = tone === "blocked";
    return (
      <Card
        padding={12}
        accessibilityLabel={[title, detail].join(", ")}
        onPress={onPress}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 36,
              height: 36,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
              backgroundColor:
                theme.colors[ok ? "bg.success" : bad ? "bg.retry" : "bg.info"],
            }}
          >
            <Ionicons
              name={ok ? "checkmark" : bad ? "alert" : "information"}
              size={20}
              color={
                theme.colors[
                  ok ? "text.success" : bad ? "text.retry" : "text.link"
                ]
              }
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="headline">{title}</Text>
            <Text variant="callout" color="text.secondary">
              {detail}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={theme.colors["text.secondary"]}
          />
        </View>
      </Card>
    );
  }
  const statusRow = (
    label: string,
    state: ReturnType<typeof access>,
    action = settings,
  ) => row(label, t(`alarmCheck.${state}`), action, state);
  const result = returning && !answer;
  const warning = blocked || schedule === "unconfirmed" || answer === "no";
  return (
    <Screen
      inTabs
      testID="alarm-help"
      footer={
        result ? (
          <View style={{ gap: 8 }}>
            <Button
              label={t("alarmCheck.yes")}
              onPress={() => setAnswer("yes")}
            />
            <Button
              variant="secondary"
              label={t("alarmCheck.no")}
              onPress={() => setAnswer("no")}
            />
          </View>
        ) : testId ? (
          <View style={{ gap: 8 }}>
            <Button
              testID="help-run-test"
              label={t("alarmCheck.test")}
              onPress={() => void runTest()}
              loading={launching}
              disabled={flow !== "none"}
            />
            <Text variant="footnote" align="center" color="text.secondary">
              {t("alarmCheck.testNote")}
            </Text>
          </View>
        ) : platform !== "web" && native ? (
          <Button label={t("alarmCheck.manage")} onPress={openAlarms} />
        ) : undefined
      }
    >
      {header}
      <Card tone={result ? "bg.info" : warning ? "bg.retry" : "bg.success"}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Text variant="title.2">
              {t(
                result
                  ? "alarmCheck.result"
                  : warning
                    ? "alarmCheck.attention"
                    : answer === "yes"
                      ? "alarmCheck.success"
                      : "alarmCheck.heading",
              )}
            </Text>
            <Text variant="callout" color="text.secondary">
              {t(
                answer === "no"
                  ? "alarmCheck.advice"
                  : returning
                    ? "alarmCheck.limit"
                    : warning
                      ? "alarmCheck.warning"
                      : "alarmCheck.intro",
              )}
            </Text>
          </View>
          <Companion pose="waving" size={82} />
        </View>
      </Card>
      {message ? (
        <Text accessibilityLiveRegion="polite" color="text.retry">
          {t(`alarmCheck.${message}`)}
        </Text>
      ) : null}
      {!result && (
        <>
          <Text variant="title.3">{t("alarmCheck.checks")}</Text>
          {!native ? (
            <Text>
              {t(
                platform === "web"
                  ? "alarmCheck.web"
                  : older
                    ? "alarmCheck.older"
                    : device.bridge === null
                      ? "alarmCheck.unknown"
                      : "alarmCheck.unsupported",
              )}
            </Text>
          ) : (
            <>
              <View style={{ gap: 8 }}>
                {statusRow(t("alarmCheck.permission"), permission)}
                {row(
                  t("alarmCheck.schedule"),
                  t(`alarmCheck.${schedule}`),
                  alarmsFetchError ? retryLoadAlarms : openAlarms,
                  schedule === "scheduled"
                    ? "allowed"
                    : schedule === "unconfirmed" || schedule === "readFailed"
                      ? "blocked"
                      : "unknown",
                )}
                {platform === "android" && (
                  <>
                    {statusRow(
                      t("alarmCheck.notifications"),
                      access(permissions?.notifications),
                    )}
                    {permissions?.fullScreenIntent !== "not-applicable" &&
                      statusRow(
                        t("alarmCheck.screen"),
                        access(permissions?.fullScreenIntent),
                        () => open(openAndroidFullScreenSettings),
                      )}
                    {statusRow(
                      t("alarmCheck.battery"),
                      access(permissions?.ignoreBatteryOptimizations),
                      () => open(requestBatteryOptimizationExemption),
                    )}
                  </>
                )}
                {row(t("alarmCheck.sound"), t("alarmCheck.volume"), openAlarms)}
                {statusRow(t("alarmCheck.mic"), access(device.mic?.status))}
                {statusRow(
                  t("alarmCheck.camera"),
                  access(device.camera?.status),
                )}
              </View>
              <Text variant="footnote" color="text.secondary">
                {t("alarmCheck.optional")}
              </Text>
            </>
          )}
          {platform !== "web" && (
            <Button
              variant="secondary"
              label={t("alarmCheck.open")}
              onPress={settings}
            />
          )}
          <Button
            variant="secondary"
            label={t("alarmCheck.check")}
            onPress={() => {
              setMessage(null);
              refresh();
              if (alarmsFetchError) retryLoadAlarms();
            }}
          />
          <Card>
            <Text variant="headline">{t("alarmCheck.help")}</Text>
            <Text variant="callout" color="text.secondary">
              {t("alarmCheck.tip")}
            </Text>
            <Button
              variant="ghost"
              label={t("alarmCheck.support")}
              onPress={() =>
                open(() => Linking.openURL("mailto:support@trybiblewake.com"))
              }
            />
          </Card>
        </>
      )}
    </Screen>
  );
}
