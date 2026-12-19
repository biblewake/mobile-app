import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, NativeModules, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type RevenueCatUIType from "react-native-purchases-ui";

import colors from "@/constants/colors";
import { getAlarmSession, useAlarmSession } from "@/features/shell/alarmSession";
import { useSubscription } from "@/lib/revenuecat";
import { selectHardPaywallOffering } from "@/lib/remotePaywall";

const theme = colors.light;

/** Lazy loading preserves the project's native billing startup isolation. */
function loadPaywallUI(): typeof RevenueCatUIType {
  if (!NativeModules.RNPaywalls) {
    throw new Error("Install a new Bible Wake development or release build to load the RevenueCat paywall.");
  }
  return (require("react-native-purchases-ui") as {
    default: typeof RevenueCatUIType;
  }).default;
}

export default function PaywallScreen() {
  const insets = useSafeAreaInsets();
  const {
    offerings, isSubscribed, billingError, retryBilling, canPresentPaywall,
    billingIdentityKey, presentRemotePaywall,
  } = useSubscription();
  const [attempt, setAttempt] = useState(0);
  // The native paywall is its own window, and RevenueCat can't dismiss it from JS: never present it
  // while an alarm is up (QA-02). It opens once the alarm flow ends, if this screen is still here.
  const alarmUp = useAlarmSession().flow !== "none";
  const [status, setStatus] = useState<{ message: string; dismissed: boolean } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const activeIdentity = useRef(billingIdentityKey);
  activeIdentity.current = billingIdentityKey;
  const present = useRef(presentRemotePaywall);
  present.current = presentRemotePaywall;
  const offering = selectHardPaywallOffering(offerings);
  // Expo Go uses a mocked paywall. Don't mistake it for the published design.
  const previewOnly = Platform.OS === "web" ||
    Constants.executionEnvironment === "storeClient";

  useEffect(() => {
    mounted.current = true;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => !isSubscribed);
    return () => {
      mounted.current = false;
      listener.remove();
    };
  }, [isSubscribed]);

  useEffect(() => {
    if (alarmUp || previewOnly || !canPresentPaywall || !offering || billingError || inFlight.current) return;
    inFlight.current = true;
    setStatus(null);
    const isCurrent = () => mounted.current && activeIdentity.current === billingIdentityKey;
    void (async () => {
      try {
        const ui = loadPaywallUI();
        // present.current (presentRemotePaywall) checks for a ringing alarm at the moment of
        // presentation (QA-02) and returns NOT_PRESENTED.
        const result = await present.current(
          (selectedOffering) =>
            ui.presentPaywall({
              offering: selectedOffering,
              displayCloseButton: false,
            }),
          offering,
        );
        if (!isCurrent()) return;
        if (getAlarmSession().flow !== "none") return;
        if (result === "ERROR" || result === "NOT_PRESENTED") {
          setStatus({ message: "Unable to display your subscription options. Check that the RevenueCat paywall is published on the default offering, then try again.", dismissed: false });
        } else if (result === "CANCELLED") {
          setStatus({ message: "Your seven days of free access have ended. An active subscription is required to continue using Bible Wake.", dismissed: true });
        }
        // Only the root access gate can navigate Home after premium is active.
      } catch (error) {
        if (isCurrent()) setStatus({
          message: error instanceof Error ? error.message : "Unable to load your subscription.",
          dismissed: false,
        });
      } finally {
        inFlight.current = false;
      }
    })();
    // The native presentation is deliberately not cancelled during cleanup:
    // Android identity changes must wait for its transaction to settle.
  }, [alarmUp, previewOnly, canPresentPaywall, offering, billingIdentityKey, billingError, attempt]);

  const retry = async () => {
    if (inFlight.current) return;
    setRetrying(true);
    setStatus(null);
    try {
      await retryBilling();
      setAttempt((value) => value + 1);
    } finally {
      setRetrying(false);
    }
  };

  const message = previewOnly
    ? "The published RevenueCat paywall is displayed in Bible Wake's native iOS and Android builds. This browser/Expo Go preview does not render that remote design."
    : status?.message ?? (billingError
      ? "Unable to load your subscription or plans. Check your connection and try again."
      : offerings && !offering
        ? "The default offering is unavailable or has no packages for this store. Check its RevenueCat configuration and try again."
        : null);

  return (
    <View style={[styles.status, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <Text style={styles.title}>Bible Wake subscription</Text>
      {message ? <Text style={styles.message}>{message}</Text> : (
        <><ActivityIndicator color={theme.accent} /><Text style={styles.message}>Loading your subscription…</Text></>
      )}
      {message && !previewOnly && (
        <Pressable testID="retry-billing" accessibilityRole="button" disabled={retrying}
          onPress={() => void retry()} style={styles.button}>
          <Text style={styles.buttonText}>{retrying ? "Trying again…" : status?.dismissed ? "View subscriptions" : "Try again"}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  status: { flex: 1, backgroundColor: theme.background, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 20 },
  title: { color: theme.foreground, fontFamily: "Inter_700Bold", fontSize: 24, textAlign: "center" },
  message: { color: theme.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 16, lineHeight: 24, textAlign: "center" },
  button: { backgroundColor: theme.accent, borderRadius: colors.radius, paddingHorizontal: 28, paddingVertical: 14 },
  buttonText: { color: theme.accentForeground, fontFamily: "Inter_600SemiBold", fontSize: 16 },
});
