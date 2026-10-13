import React, { useEffect } from "react";
import { Alert, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import type { PurchasesPackage } from "react-native-purchases";

import { OL, ONBOARDING_ORANGE } from "@/components/onboarding/primitives";
import { PaywallBottom } from "@/components/PaywallBottom";
import { REVENUECAT_ENTITLEMENT_IDENTIFIER, useSubscription } from "@/lib/revenuecat";

const FEATURES = [
  {
    title: "Dismiss by Reciting Verses",
    body: "Start every morning with God's Word on your lips to turn off alarm",
  },
  {
    title: "Track Your Scripture Growth",
    body: "Keep track of your memorized scriptures and growth stats.",
  },
  {
    title: "Alarm Built for Your Faith",
    body: "Turn your wake-up into a purposeful moment of devotion.",
  },
];

export default function PaywallScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    offerings, purchasePackage, restore, isPurchasing, isRestoring,
    introEligible, isSubscribed, billingError, retryBilling,
  } =
    useSubscription();

  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => !isSubscribed);
    return () => listener.remove();
  }, [isSubscribed]);

  const annualPkg = offerings?.current?.availablePackages.find(
    (p) => p.identifier === "$rc_annual",
  );
  const weeklyPkg = offerings?.current?.availablePackages.find(
    (p) => p.identifier === "$rc_weekly",
  );

  const handlePurchase = async (pkg: PurchasesPackage) => {
    try {
      const info = await purchasePackage(pkg);
      if (info?.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER]) {
        router.replace("/(tabs)");
      } else if (info) {
        Alert.alert("Subscription not active", "The purchase hasn't activated access yet. Please try Restore Purchases.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong.";
      Alert.alert("Purchase Failed", msg);
    }
  };

  const handleRestore = async () => {
    try {
      const info = await restore();
      const hasEntitlement =
        info?.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined;
      if (hasEntitlement) {
        router.replace("/(tabs)");
      } else if (info !== null) {
        Alert.alert("No Purchases Found", "We couldn't find any previous purchases to restore.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong.";
      Alert.alert("Restore Failed", msg);
    }
  };

  const paddingTop = insets.top + (Platform.OS === "web" ? 67 : 16);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: OL.background }}
      contentContainerStyle={[
        styles.container,
        { paddingTop, paddingBottom: insets.bottom + 24 },
      ]}
    >
      {/* Top section */}
      <View style={styles.top}>
        <Text style={styles.title}>Keep waking up{"\n"}with Purpose</Text>
        <Text style={styles.expiryMessage}>
          Your 7 days of free access have ended. Subscribe to continue using Bible Wake.
        </Text>

        <View style={styles.featureList}>
          {FEATURES.map((f) => (
            <View key={f.title} style={styles.featureRow}>
              <View style={styles.featureCircle}>
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
              </View>
              <View style={styles.featureTextWrap}>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureBody}>{f.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Bottom — shared plan toggle + CTA + footer */}
      <View style={styles.bottom}>
        {billingError && (
          <View style={styles.billingError}>
            <Text style={styles.expiryMessage}>
              {Platform.OS === "web"
                ? "Subscriptions are available in the iOS or Android app."
                : "Unable to load your subscription or plans. Check your connection and try again."}
            </Text>
            {Platform.OS !== "web" && (
              <Pressable
                testID="retry-billing"
                accessibilityRole="button"
                disabled={isPurchasing || isRestoring}
                onPress={() => void retryBilling()}
              >
                <Text style={{ color: ONBOARDING_ORANGE, textAlign: "center", fontFamily: "Inter_600SemiBold" }}>Try again</Text>
              </Pressable>
            )}
          </View>
        )}
        <PaywallBottom
          annualPkg={annualPkg}
          weeklyPkg={weeklyPkg}
          onPurchase={handlePurchase}
          onRestore={handleRestore}
          isPurchasing={isPurchasing}
          isRestoring={isRestoring}
          introEligible={introEligible}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: OL.background,
    paddingHorizontal: 24,
    justifyContent: "space-between",
  },
  top: {
    flex: 1,
    justifyContent: "center",
    gap: 32,
  },
  title: {
    fontSize: 34,
    fontFamily: "Inter_700Bold",
    color: OL.foreground,
    letterSpacing: -0.8,
    lineHeight: 42,
    textAlign: "center",
  },
  expiryMessage: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    color: OL.mutedForeground,
    textAlign: "center",
  },
  billingError: { gap: 10, marginVertical: 12 },
  featureList: {
    gap: 20,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  featureCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ONBOARDING_ORANGE,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 1,
  },
  featureTextWrap: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    color: OL.foreground,
    lineHeight: 22,
  },
  featureBody: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: OL.mutedForeground,
    lineHeight: 20,
    marginTop: 2,
  },
  bottom: {},
});
