import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Stack, useRouter, useSegments, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import Constants from "expo-constants";
import React, { useEffect, useRef } from "react";
import {
  AppState,
  AppStateStatus,
  Appearance,
  Platform,
  View,
} from "react-native";
// Initializes i18next with the device language before the first render (D-009).
import "@/lib/i18n";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AlarmProvider } from "@/context/AlarmContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { UiThemeProvider, useAppFonts } from "@/components/ui";
import { ensureAndroidAlarmChannel, cancelRetiredFollowUpNotifications } from "@/lib/alarmScheduler";
import { isRetiredAlarmEvent } from "@/lib/wakeUpChecks";
import {
  registerBackgroundAlarmTask,
  rescheduleAllAlarms,
} from "@/lib/backgroundAlarmCheck";
import { getLaunchPayload, initAlarmKit, cancelAlarmKit, cancelRetiredAlarmKitFollowUps } from "@/lib/alarmKitScheduler";
import { SubscriptionProvider, useSubscription } from "@/lib/revenuecat";
import { useAnalytics } from "@/features/analytics";
import { useNativeRingingSession } from "@/features/alarm/useNativeRingingSession";
import { purgeLeftoverVoiceRecordings } from "@/hooks/voiceRecordingFiles";
import { isFreeTrialActive, resolveAppAccess } from "@/lib/access";
import { resolveRootLayer } from "@/lib/contracts/navigation";
import { accessStateFor, isAlarmRoute, planRootGate } from "@/lib/rootGate";
import {
  beginAlarmRinging,
  getAlarmSession,
  useAlarmSession,
  type AlarmSession,
} from "@/features/shell/alarmSession";
import { RINGING_PATH, reportRootDecision, takePendingLink } from "@/features/shell/deepLinks";
import { GateView } from "@/features/shell/GateView";
import { useSettlementSync } from "@/features/settlement";
import { useSettlementReactions } from "@/features/companion/settlementReactions";

// ── Module-level: only TaskManager.defineTask calls are safe here ─────────────
// All other native void-method calls are deferred to useEffect in RootLayout.
// Under New Architecture, a void TurboModule method that throws on a background
// GCD thread causes a SIGSEGV because convertNSExceptionToJSError tries to write
// into the Hermes heap off the JS thread. Deferring to useEffect ensures the
// React runtime is fully up before any native calls are made.

try {
  SplashScreen.preventAutoHideAsync();
} catch {
  // Swallow — SplashScreen is best-effort; app must not crash if it fails
}

// ── Global JS error handler ───────────────────────────────────────────────────
// Catches any unhandled JS exception (including void-fired async rejections)
// and swallows them instead of forwarding to React Native's default fatal
// handler. The default handler calls RCTFatal, which aborts the process with
// SIGABRT — the crash seen on every TestFlight build. The native trace only
// ever shows the reporting path (RCTExceptionsManager → RCTFatal), never the
// real JS error.
//
// A shipped app must degrade gracefully, never hard-crash on launch (App
// Review rejects launch crashes outright). By NOT forwarding to the default
// handler the app stays alive.
//
// This is set last at module top level so nothing else can overwrite it.
if (Platform.OS !== "web" && typeof ErrorUtils !== "undefined") {
  ErrorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
    if (__DEV__) {
      console.error("[GlobalHandler]", isFatal ? "FATAL" : "non-fatal", error);
    }
    // Intentionally swallow — never call the default handler (RCTFatal → SIGABRT).
  });
}

const queryClient = new QueryClient();

// ── AlarmKit stale-denied migration ──────────────────────────────────────────
// Prior builds called configure() before requestAuthorization(), which could
// leave the native module in a bad state and cause requestAuthorization() to
// throw silently. That exception was caught and returned as "denied", so
// AK_AUTH_DENIED_KEY was written even though the dialog never appeared.
// On first launch of a fixed build, clear any stale "denied" flag so the
// dialog can be shown properly.

const AK_MIGRATION_V1_KEY = "@bible_wake_ak_migration_v1";

async function clearStaleAlarmKitDenied() {
  try {
    const done = await AsyncStorage.getItem(AK_MIGRATION_V1_KEY);
    if (done) return;
    await AsyncStorage.removeItem("@bible_wake_ak_auth_denied");
    await AsyncStorage.setItem(AK_MIGRATION_V1_KEY, "1");
  } catch {
    // best-effort
  }
}

/**
 * Expo Go SDK 53 forces New Architecture on, which crashes the gesture-handler
 * TurboModule at import time when newArchEnabled is false in app.json. Lazy-
 * require GestureHandlerRootView so the module is never evaluated in Expo Go,
 * falling back to a plain View (gestures still work via JS-driven fallbacks).
 */
const isExpoGo = Constants.executionEnvironment === "storeClient";

/**
 * Expo Go SDK 53 forces New Architecture on, which crashes the gesture-handler
 * TurboModule at import time when newArchEnabled is false in app.json. Lazy-
 * require GestureHandlerRootView so the module is never evaluated in Expo Go,
 * falling back to a plain View (gestures still work via JS-driven fallbacks).
 */
function GestureWrapper({ children }: { children: React.ReactNode }) {
  if (isExpoGo || Platform.OS === "web") {
    return <View style={{ flex: 1 }}>{children}</View>;
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { GestureHandlerRootView } =
    require("react-native-gesture-handler") as typeof import("react-native-gesture-handler");
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {children}
    </GestureHandlerRootView>
  );
}

function RootLayoutNav() {
  const {
    onboardingComplete,
    isAnonymous,
    user,
    isGuest,
    reviewAccess,
    reviewAccessLoading,
    freeTrialEndsAt,
    freeTrialLoading,
    freeTrialError,
    refreshFreeTrial,
    isLoading: authLoading,
  } = useAuth();
  const { isSubscribed, isLoading: subscriptionLoading } = useSubscription();
  const segments = useSegments();
  const router = useRouter();
  // Development builds skip onboarding and the paywall, unless
  // EXPO_PUBLIC_DEV_GATES=on asks for the real gates (to test them).
  const devSkipGates = __DEV__ && process.env.EXPO_PUBLIC_DEV_GATES !== "on";
  const hasAndroidReviewAccess =
    Platform.OS === "android" && !isAnonymous && reviewAccess;
  const reviewAccessDecisionLoading =
    Platform.OS === "android" && !!user && !isAnonymous && reviewAccessLoading;
  // The access switch (lib/access.ts, D-011): everything is free, so this is
  // onboarding then the app, with no trial, review or subscription check.
  const accessDestination = resolveAppAccess({
    onboardingComplete,
    authLoading,
    freeTrialLoading: freeTrialLoading || (freeTrialError && !freeTrialEndsAt),
    freeTrialActive: isFreeTrialActive(freeTrialEndsAt),
    hasUser: !!user,
    isGuest,
    isAnonymous,
    reviewAccessDecisionLoading,
    hasAndroidReviewAccess,
    subscriptionLoading,
    isSubscribed,
    enforceAccountScopedAccess: Platform.OS === "android",
  });

  // ── Query cache lifecycle: clear on sign-out, invalidate on sign-in ─────────
  // prevUserIdRef starts as `undefined` (uninitialized sentinel) so the first
  // render is skipped and we only react to actual transitions.
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const currUserId = user?.id ?? null;
    if (prevUserIdRef.current === undefined) {
      // First render — record initial value, no action needed.
      prevUserIdRef.current = currUserId;
      return;
    }
    if (prevUserIdRef.current !== currUserId) {
      if (!currUserId) {
        // User signed out — wipe ALL cached query data so the next account
        // sees no stale streak, alarm, or profile data from the previous session.
        queryClient.clear();
      } else {
        // User signed in (or switched accounts) — force an immediate refetch of
        // all active queries so tabs load data on first render without waiting
        // for the staleTime to expire.
        void queryClient.invalidateQueries();
      }
      prevUserIdRef.current = currUserId;
    }
  }, [user]);

  // ── The gating rule (navigation contract §3.4) ────────────────────────────
  // The alarm flow comes from the alarm session store (today's ringing
  // signals below, A3's native module later), never from the route, and it
  // is checked before access: while an alarm rings or its recital is open,
  // nothing redirects and nothing is drawn over it. Development builds still
  // skip onboarding and the paywall (access "open"), never the alarm.
  // The decision is pure (lib/rootGate.ts) so lib/alarmStopPath.test.mjs and
  // lib/rootGate.test.mjs can exercise it.
  const alarmSession = useAlarmSession();
  const access = accessStateFor(accessDestination, devSkipGates);
  const currentRoute = segments[0];
  const decision = resolveRootLayer({ alarmFlow: alarmSession.flow, access });
  const plan = planRootGate({ decision, currentRoute });

  useEffect(() => {
    reportRootDecision(decision);
  });

  // The session the ringing route was last opened for, so it opens once per ring.
  const shownSessionRef = useRef<AlarmSession | null>(null);
  useEffect(() => {
    // Read the session as it is now, not as rendered: the ringing screen may
    // have registered itself in this same commit.
    const live = getAlarmSession();
    const livePlan = planRootGate({ decision: resolveRootLayer({ alarmFlow: live.flow, access }), currentRoute });
    if (livePlan.showAlarm) {
      if (!isAlarmRoute(currentRoute) && shownSessionRef.current !== live) {
        shownSessionRef.current = live;
        router.push({ pathname: RINGING_PATH, params: live.params });
      }
      return;
    }
    if (livePlan.redirect) {
      router.replace(livePlan.redirect);
      return;
    }
    if (live.flow === "none" && access === "open") {
      // A link that arrived while a gate or the alarm was up opens now.
      const pending = takePendingLink();
      if (pending) router.push(pending as Href);
    }
  }, [access, alarmSession, currentRoute, router]);

  // ── Settlement sync (BW-G2-10) ─────────────────────────────────────────────
  // Queued activity settlements go out at launch, on every foreground and on
  // sign-in. Mounted after the gate effect above, so the alarm layer is
  // decided first; the flush is async network work and never awaits in render,
  // so it can't delay or cover the ringing screen.
  useSettlementSync();

  // ── The dove reacts to settlements (QA-12) ─────────────────────────────────
  // A settled lesson, review, recital or confession makes the dove cheer,
  // celebrate a milestone or grow, once per settlement. A subscription and a
  // store update only: nothing on the alarm path waits on it.
  useSettlementReactions();

  // ── Analytics (BW-G2-09) ───────────────────────────────────────────────────
  // Dictionary-checked client events: app_opened, alarm_stopped from the native
  // module's events, and the device queue. track() never waits, so this can't
  // delay or cover the ringing screen either.
  useAnalytics();

  // ── iOS: foreground handler — reschedule alarms + check AlarmKit payload ──
  // Combined into one AppState listener to handle both cold launch and warm
  // foreground events (e.g. user taps Dismiss/Snooze from the system alarm UI
  // while the app is already in the background).
  //
  // getLaunchPayload() is idempotent for the current launch event: AlarmKit
  // sets it when foregrounding the app; it returns null on ordinary app-switches
  // unrelated to an alarm action.
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  useEffect(() => {
    void cancelRetiredFollowUpNotifications().catch((error) => {
      console.warn("[BibleWake] Could not clean up retired follow-up notifications:", error);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    // expo-alarm-kit is a custom native module — not available in Expo Go.
    // Calling require("expo-alarm-kit") in Expo Go fires a [GlobalHandler] FATAL
    // log even though the try/catch in getAk() handles the error, because Expo
    // Go's require machinery also notifies ErrorUtils before the catch runs.
    if (isExpoGo) return;

    initAlarmKit().then(cancelRetiredAlarmKitFollowUps).catch((e) => {
      if (__DEV__) console.warn("[AlarmKit] init failed:", e);
    });

    const handleForeground = () => {
      // Read delivery first; normal foregrounds restore the main schedules.
      const payload = getLaunchPayload();

      if (!payload?.alarmId) {
        rescheduleAllAlarms().catch(() => {});
        return;
      }

      const rawId = payload.alarmId as string;
      if (isRetiredAlarmEvent({ alarmId: rawId })) {
        void cancelAlarmKit(rawId);
        return;
      }
      // The alarm layer: the root opens the ringing screen above any gate.
      beginAlarmRinging({ alarmId: rawId, fromAlarmKit: "true" });
    };

    // Run immediately on cold launch.
    handleForeground();

    const subscription = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        const prev = appStateRef.current;
        appStateRef.current = nextState;
        if (
          nextState === "active" &&
          (prev === "background" || prev === "inactive")
        ) {
          handleForeground();
        }
      },
    );
    return () => subscription.remove();
  }, [router]); // router is stable but listed to satisfy exhaustive-deps

  // ── Cold-launch: app opened by tapping an alarm notification (Android) ────
  useEffect(() => {
    if (Platform.OS !== "android") return;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        const data = response.notification.request.content.data as {
          alarmId?: string;
          type?: string;
        };
        if (isRetiredAlarmEvent(data)) return;
        if (data?.alarmId) {
          beginAlarmRinging({ alarmId: data.alarmId, type: data.type ?? "verse" });
        }
      })
      .catch(() => {});
  }, []); // run once on mount

  // ── Foreground / background notification tap listener ─────────────────────
  // Android: handles alarm notifications.
  // iOS: handles non-alarm notifications (verse-of-the-day, etc.) only —
  //      AlarmKit alarms are handled via getLaunchPayload() above.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as {
          alarmId?: string;
          type?: string;
        };
        // On iOS, alarm navigation is handled by AlarmKit payload; skip here.
        if (Platform.OS === "ios" && data?.alarmId) return;
        if (isRetiredAlarmEvent(data)) return;
        if (data?.alarmId) {
          beginAlarmRinging({ alarmId: data.alarmId, type: data.type ?? "verse" });
        }
      },
    );
    return () => subscription.remove();
  }, [router]);

  // The Stack stays mounted at all times, the alarm route included: a gate
  // is drawn as a view over it, and only when the decision is a gate. (The
  // old early `return null` while onboarding state loaded also blanked a
  // ringing alarm on a cold start; the loading gate view replaces it.)
  // Keeping the Stack mounted also keeps the paywall's page state alive
  // through a mid-session access blip.
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="journey/index" options={{ headerShown: false }} />
        <Stack.Screen
          name="(activity)"
          options={{ headerShown: false, presentation: "fullScreenModal" }}
        />
        <Stack.Screen
          name="onboarding"
          options={{ headerShown: false, animation: "none" }}
        />
        <Stack.Screen
          name="paywall"
          options={{ headerShown: false, animation: "none", gestureEnabled: false }}
        />
        <Stack.Screen
          name="alarm/ringing"
          options={{
            headerShown: false,
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
      </Stack>
      {plan.overlay !== "none" && (
        <GateView
          kind={plan.overlay}
          accessError={freeTrialError && !freeTrialEndsAt}
          onRetry={() => void refreshFreeTrial()}
        />
      )}
    </View>
  );
}

function RootLayout() {
  // The rebuild's Nunito and Literata plus the legacy screens' Inter. The app
  // draws with the system font if they are slow or fail (useAppFonts).
  const fonts = useAppFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // ── Native rings (BW-G3-02) ────────────────────────────────────────────────
  // What the native alarm says is ringing starts the alarm session, so the
  // ringing screen comes up above any gate even with no link (iOS AlarmKit, or
  // the app already open). It never ends or replaces a session in progress.
  // Up here, before the font wait, so a cold start finds the ring at once.
  useNativeRingingSession();
  // While an alarm is up, nothing waits for fonts (QA-11c): the ringing screen
  // draws at once with the system font and switches when the fonts load.
  const alarmUp = useAlarmSession().flow !== "none";

  // ── Deferred native initialization ────────────────────────────────────────
  // These calls use void TurboModule methods. Under New Architecture, a void
  // TurboModule method that throws on a background GCD thread causes SIGSEGV
  // (Hermes heap write off the JS thread). Running them inside useEffect
  // ensures the React/Hermes runtime is fully up before any native calls fire.
  useEffect(() => {
    if (Platform.OS === "web") return;

    // Clear any stale AlarmKit "denied" flag written by the buggy configure()-before-auth path.
    clearStaleAlarmKitDenied().catch(() => {});

    // Voice recordings never stay on the device (QA-08): delete any a previous
    // run left behind (killed mid-recital). Best-effort, never awaited.
    void purgeLeftoverVoiceRecordings();

    // Configure foreground notification presentation.
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
    } catch {
      // Swallow — if the native layer throws, we degrade gracefully
    }

    // Register the background alarm task. Extra synchronous try-catch in
    // addition to the internal one in registerBackgroundAlarmTask so that
    // any synchronous native throw before a Promise is returned is contained.
    try {
      registerBackgroundAlarmTask().catch(() => {});
    } catch {
      // Swallow — background fetch is best-effort
    }

    // Create the max-importance Android notification channel.
    if (Platform.OS === "android") {
      try {
        ensureAndroidAlarmChannel().catch(() => {});
      } catch {
        // Swallow — best-effort
      }
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") {
      Appearance.setColorScheme?.("light");
    }
  }, []);

  useEffect(() => {
    if (fonts.settled || alarmUp) {
      SplashScreen.hideAsync();
    }
  }, [fonts.settled, alarmUp]);

  if (!fonts.settled && !alarmUp) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ThemeProvider>
          <UiThemeProvider fontsReady={fonts.ready}>
            <QueryClientProvider client={queryClient}>
              <GestureWrapper>
                <AuthProvider>
                  <SubscriptionProvider>
                    <AlarmProvider>
                      <RootLayoutNav />
                    </AlarmProvider>
                  </SubscriptionProvider>
                </AuthProvider>
              </GestureWrapper>
            </QueryClientProvider>
          </UiThemeProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default RootLayout;
