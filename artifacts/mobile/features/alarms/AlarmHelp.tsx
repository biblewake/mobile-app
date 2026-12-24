/**
 * Alarm reliability (V3, Figma E02, E04, E05, E07 and Settings E02): what this phone reports, never a
 * guess. Unknown stays unknown, and a finished test never claims that the next alarm will ring.
 * Opening it asks for nothing, plays nothing and schedules nothing.
 */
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
  LoadingState,
  Screen,
  Text,
  useTheme,
} from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { nativeAlarm, alarmBridgeKind } from "@/features/alarm";
import { Pressable } from "@/components/ui/TapTarget";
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
  const header = (title: string, body?: string) => (
    <View>
      <Pressable haptic="none" accessibilityRole="button" accessibilityLabel={t("onboarding.back")} onPress={back}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start", paddingRight: 12 }}>
        <Ionicons name="chevron-back" size={18} color={theme.colors["text.link"]} />
        <Text variant="callout" color="text.link">{t("alarmCheck.back")}</Text>
      </Pressable>
      <Text variant="title.1" accessibilityRole="header">{title}</Text>
      {body ? <Text variant="callout" color="text.secondary">{body}</Text> : null}
    </View>
  );
  if (!device || !isLoaded)
    return (
      <Screen>
        {header(t("alarmCheck.heading"))}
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
  const recheck = () => {
    setMessage(null);
    refresh();
    if (alarmsFetchError) retryLoadAlarms();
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
  /** One fact about this phone. The icon repeats the words, so colour is never the only sign. */
  function row(
    title: string,
    detail: string,
    onPress: () => void,
    tone: "allowed" | "blocked" | "unknown" = "unknown",
  ) {
    const icon = tone === "allowed" ? "checkmark" : tone === "blocked" ? "alert-circle" : "chevron-forward";
    const ink = tone === "allowed" ? "text.success" : tone === "blocked" ? "text.retry" : "text.secondary";
    return (
      <Pressable
        key={title}
        accessibilityRole="button"
        accessibilityLabel={[title, detail].join(", ")}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, paddingHorizontal: 14, paddingVertical: 12,
          borderWidth: 1, borderColor: theme.colors["border.subtle"], borderRadius: theme.radius.lg,
          backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.85 : 1,
        })}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{title}</Text>
          <Text variant="footnote" color={tone === "blocked" ? "text.retry" : "text.secondary"}>{detail}</Text>
        </View>
        <Ionicons name={icon} size={20} color={theme.colors[ink]} />
      </Pressable>
    );
  }
  const statusRow = (
    label: string,
    state: ReturnType<typeof access>,
    action = settings,
  ) => row(label, t(`alarmCheck.${state}`), action, state);
  const result = returning && !answer;
  const warning = blocked || schedule === "unconfirmed" || answer === "no";
  const note = (title: string, body: string, tone: "bg.info" | "bg.streak" = "bg.info", action?: React.ReactNode) => (
    <Card tone={tone}>
      <Text variant="title.3">{title}</Text>
      <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{body}</Text>
      {action}
    </Card>
  );
  // Back from a test: what it was, and whether it was heard. Nothing about the next alarm.
  if (result) {
    return (
      <Screen
        testID="alarm-help-result"
        footer={
          <View style={{ gap: 8 }}>
            <Button label={t("alarmCheck.yes")} onPress={() => setAnswer("yes")} />
            <Button variant="secondary" label={t("alarmCheck.no")} onPress={() => setAnswer("no")} />
          </View>
        }
      >
        {header(t("alarmCheck.finished"), t("alarmCheck.limit"))}
        {note(t("alarmCheck.practice"), t("alarmCheck.practiceBody"))}
        <Text variant="title.2" accessibilityRole="header">{t("alarmCheck.result")}</Text>
      </Screen>
    );
  }
  const title = t(warning ? "alarmCheck.attention" : answer === "yes" ? "alarmCheck.success" : "alarmCheck.heading");
  const lead = t(answer === "no" ? "alarmCheck.advice" : returning ? "alarmCheck.limit" : warning ? "alarmCheck.warning" : "alarmCheck.intro");
  return (
    <Screen
      testID="alarm-help"
      footer={
        platform === "web" ? undefined : blocked ? (
          <View style={{ gap: 8 }}>
            <Button testID="help-settings" label={t("alarmCheck.open")} onPress={settings} />
            <Button variant="secondary" label={t("alarmCheck.check")} onPress={recheck} />
          </View>
        ) : native ? (
          <Button label={t(warning ? "alarmCheck.manage" : "actions.done")} onPress={warning ? openAlarms : back} />
        ) : undefined
      }
    >
      {header(title, lead)}
      {message ? (
        <Text accessibilityLiveRegion="polite" color="text.retry">
          {t(`alarmCheck.${message}`)}
        </Text>
      ) : null}
      {warning && native && answer !== "no"
        ? note(t("alarmCheck.next"), t(blocked ? "alarmCheck.nextAccess" : "alarmCheck.nextSchedule"), "bg.streak")
        : null}
      <>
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
          {testId
            ? note(
                t("alarmCheck.try"),
                t("alarmCheck.testNote"),
                "bg.info",
                <Button testID="help-run-test" variant="ghost" label={t("alarmCheck.test")} onPress={() => void runTest()} loading={launching} disabled={flow !== "none"} />,
              )
            : null}
          {platform !== "web" && !blocked ? (
            <View>
              <Button variant="ghost" size="md" label={t("alarmCheck.open")} onPress={settings} style={{ alignSelf: "center" }} />
              <Button variant="ghost" size="md" label={t("alarmCheck.check")} onPress={recheck} style={{ alignSelf: "center" }} />
            </View>
          ) : null}
          <Card>
            <Text variant="title.3">{t("alarmCheck.help")}</Text>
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
    </Screen>
  );
}
