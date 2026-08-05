import React, { createContext, useContext, useEffect, useRef } from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";
import type PurchasesType from "react-native-purchases";
import type { CustomerInfo, PurchasesPackage } from "react-native-purchases";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";

const REVENUECAT_TEST_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
const REVENUECAT_IOS_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const REVENUECAT_ANDROID_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;

export const REVENUECAT_ENTITLEMENT_IDENTIFIER = "premium";

/** Whether RevenueCat was successfully configured this session. */
let rcInitialized = false;

/**
 * Set to true once initializeRevenueCat() has run to completion, whether
 * configure() succeeded or failed. Used in the isLoading computation to
 * distinguish "SDK not yet attempted" (transient — safe to defer routing)
 * from "SDK attempted but configure failed" (settled — fail closed, redirect
 * to paywall so access control is enforced).
 */
let rcAttempted = false;

/**
 * Lazily load the native `react-native-purchases` module.
 * Returns null on web so the module is never imported there
 * (importing it on web crashes immediately).
 */
function getPurchases(): typeof PurchasesType | null {
  if (Platform.OS === "web") return null;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return (require("react-native-purchases") as { default: typeof PurchasesType }).default;
}

function getRevenueCatApiKey(): string | null {
  // Expo Go (storeClient) and web can only use a test key.
  if (Platform.OS === "web" || Constants.executionEnvironment === "storeClient") {
    return REVENUECAT_TEST_API_KEY ?? null;
  }

  // For both dev and production native builds, use the platform-specific key.
  // EAS secrets (EXPO_PUBLIC_REVENUECAT_IOS/ANDROID_API_KEY) are baked into
  // every EAS build (dev client, preview, production) — they are always present
  // in native builds. Apple/Google's sandbox environment is used automatically
  // in development builds, so there is no risk of polluting production data.
  // A separate REVENUECAT_TEST_API_KEY is only needed for Expo Go, which can't
  // use the production keys.
  if (Platform.OS === "ios") return REVENUECAT_IOS_API_KEY ?? REVENUECAT_TEST_API_KEY ?? null;
  if (Platform.OS === "android") return REVENUECAT_ANDROID_API_KEY ?? REVENUECAT_TEST_API_KEY ?? null;

  return REVENUECAT_TEST_API_KEY ?? null;
}

export function initializeRevenueCat() {
  // Web: native module is unavailable — skip entirely.
  // WEB_STUB handles the subscription context on web; rcAttempted is irrelevant.
  if (Platform.OS === "web") return;

  // Guard against double-init: Purchases.configure() on iOS 26 / StoreKit2
  // throws an NSException when called a second time, which then gets
  // marshalled onto the Hermes heap from a background GCD queue and races
  // with a JS Set iteration — causing EXC_BAD_ACCESS (SIGSEGV).
  // rcInitialized is set to true on first successful configure(), so any
  // subsequent call (e.g. from a re-mounted provider) is a safe no-op.
  if (rcInitialized) return;

  // Mark as attempted regardless of outcome. This lets isLoading in
  // useSubscriptionContext distinguish "not yet tried" (keep waiting) from
  // "tried but failed" (clear loading, route to paywall — fail closed).
  rcAttempted = true;

  const apiKey = getRevenueCatApiKey();
  if (!apiKey) {
    if (__DEV__) {
      console.warn(
        "[RevenueCat] No API key found for this platform/environment. " +
        "Subscription features will be unavailable. " +
        "Make sure EXPO_PUBLIC_REVENUECAT_IOS_API_KEY / ANDROID_API_KEY are set as EAS secrets."
      );
    }
    return;
  }

  const Purchases = getPurchases();
  if (!Purchases) return;

  try {
    Purchases.setLogLevel(__DEV__ ? Purchases.LOG_LEVEL.DEBUG : Purchases.LOG_LEVEL.ERROR);
    Purchases.configure({ apiKey });
    rcInitialized = true;
  } catch (err) {
    if (__DEV__) console.warn("[RevenueCat] configure() failed:", err);
  }
}

/**
 * Fetches CustomerInfo from RevenueCat.
 *
 * Returns null (as a successful query result) when RC is not yet initialized —
 * this is the expected pre-init placeholder; the routing guard treats data==null
 * as "still loading" in that window.
 *
 * After RC is initialized, errors are allowed to propagate so that TanStack
 * Query can retry and eventually reach a terminal error state. The routing
 * guard checks !customerInfoQuery.isError to exit loading on failure (fail
 * closed — routes to paywall).  If we caught and returned null here instead,
 * the query would always succeed with null post-init and the loading gate
 * would never clear for a user whose device can't reach RevenueCat.
 */
async function safeGetCustomerInfo(): Promise<CustomerInfo | null> {
  if (!rcInitialized) return null;
  const Purchases = getPurchases();
  if (!Purchases) return null;
  // Let errors propagate — TanStack Query handles retries and error state.
  return await Purchases.getCustomerInfo();
}

function useSubscriptionContext() {
  const queryClient = useQueryClient();

  const customerInfoQuery = useQuery({
    queryKey: ["revenuecat", "customer-info"],
    queryFn: safeGetCustomerInfo,
    staleTime: 60 * 1000,
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: async () => {
      if (!rcInitialized) throw new Error("RevenueCat is not yet initialized");
      const Purchases = getPurchases();
      if (!Purchases) throw new Error("RevenueCat is not available on this platform");
      return await Purchases.getOfferings();
    },
    staleTime: 300 * 1000,
    retry: 3,
    retryDelay: 2000,
  });

  // The annual product ID from the loaded offering — used to check per-user
  // eligibility for the introductory offer (free trial).
  const annualProductId =
    offeringsQuery.data?.current?.availablePackages.find(
      (p) => p.identifier === "$rc_annual",
    )?.product.identifier ?? null;

  // Check whether the current Apple/Google account is still eligible for the
  // introductory offer on the annual product.
  //   true  — eligible (first-time subscriber, show free-trial paywall)
  //   false — ineligible (already used the trial, show no-trial paywall)
  //   null  — still loading or unknown (default to showing free-trial paywall)
  const introEligibilityQuery = useQuery({
    queryKey: ["revenuecat", "intro-eligibility", annualProductId],
    queryFn: async (): Promise<boolean | null> => {
      if (!annualProductId) return null;
      const Purchases = getPurchases();
      if (!Purchases) return null;
      try {
        const result = await Purchases.checkTrialOrIntroductoryPriceEligibility(
          [annualProductId],
        );
        const eligibility = result[annualProductId] as
          | { status?: number }
          | undefined;
        const status = eligibility?.status ?? 0;
        if (status === 2) return true;  // INTRO_ELIGIBILITY_STATUS_ELIGIBLE
        if (status === 1) return false; // INTRO_ELIGIBILITY_STATUS_INELIGIBLE
        if (status === 3) return false; // INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS
        return null;                    // INTRO_ELIGIBILITY_STATUS_UNKNOWN → treat as eligible
      } catch {
        return null; // on error treat as unknown (show trial paywall)
      }
    },
    // Only runs once offerings have loaded — which guarantees RC is initialized.
    enabled: !!annualProductId,
    staleTime: 300 * 1000,
  });

  const purchaseMutation = useMutation({
    mutationFn: async (packageToPurchase: PurchasesPackage): Promise<CustomerInfo | null> => {
      if (!rcInitialized) throw new Error("RevenueCat is not initialized");
      const Purchases = getPurchases();
      if (!Purchases) throw new Error("RevenueCat is not available on this platform");
      try {
        const { customerInfo } = await Purchases.purchasePackage(packageToPurchase);
        return customerInfo;
      } catch (err) {
        const rcErr = err as { userCancelled?: boolean };
        if (rcErr?.userCancelled) return null;
        throw err;
      }
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (): Promise<CustomerInfo | null> => {
      if (!rcInitialized) throw new Error("RevenueCat is not initialized");
      const Purchases = getPurchases();
      if (!Purchases) throw new Error("RevenueCat is not available on this platform");
      try {
        return await Purchases.restorePurchases();
      } catch (err) {
        const rcErr = err as { userCancelled?: boolean };
        if (rcErr?.userCancelled) return null;
        throw err;
      }
    },
  });

  // Refetch subscription status whenever the app comes back to the foreground.
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  useEffect(() => {
    const handleAppStateChange = (state: AppStateStatus) => {
      if (state === "active" && appStateRef.current !== "active") {
        void customerInfoQuery.refetch();
      }
      appStateRef.current = state;
    };
    const sub = AppState.addEventListener("change", handleAppStateChange);
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const isSubscribed =
    customerInfoQuery.data?.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined;

  const introEligible: boolean | null = introEligibilityQuery.data ?? null;

  const purchasePackage = async (pkg: PurchasesPackage): Promise<CustomerInfo | null> => {
    try {
      const info = await purchaseMutation.mutateAsync(pkg);
      if (info) {
        // Seed the cache immediately so isSubscribed flips to true before the
        // gatekeeper effect in _layout.tsx fires. Do NOT refetch here — an
        // immediate Purchases.getCustomerInfo() call races with Apple's sandbox
        // receipt-validation delay and can return no entitlement, overwriting
        // the correct purchase data and bouncing the user back to Part A.
        queryClient.setQueryData(["revenuecat", "customer-info"], info);
        // Cancel any in-flight refetch (e.g. the AppState foreground refetch
        // triggered when the Apple IAP sheet closes) so it cannot race against
        // and overwrite the purchase result before the gatekeeper navigates to
        // /(tabs). Without this, getCustomerInfo() called mid-purchase can
        // resolve with no entitlement and flip isSubscribed back to false.
        void queryClient.cancelQueries({ queryKey: ["revenuecat", "customer-info"] });
        return info;
      }

      // purchaseMutation resolves with null for TWO distinct cases:
      //   1. User tapped Cancel on the native purchase sheet → stay on paywall (correct)
      //   2. Apple shows "You're currently subscribed to this" → user taps OK
      //      This is treated as userCancelled by RC, but the user IS already subscribed
      //      and should be advanced past the paywall.
      //
      // Distinguish case 2 with a LIVE fetch from RC (not the stale cache).
      // The cache may be empty/stale for returning users on cold launch who jump
      // straight to step 30 (skipping step 28 where RC is normally initialized).
      const Purchases = getPurchases();
      if (Purchases && rcInitialized) {
        try {
          const fresh = await Purchases.getCustomerInfo();
          if (fresh.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined) {
            // User is subscribed — seed cache so isSubscribed flips immediately.
            queryClient.setQueryData(["revenuecat", "customer-info"], fresh);
            void queryClient.cancelQueries({ queryKey: ["revenuecat", "customer-info"] });
            return fresh;
          }
        } catch {
          // getCustomerInfo failed — treat as genuine cancel
        }
      }
      return null;
    } catch (err) {
      // Safety net: some RC versions throw instead of returning null for
      // already-owned products. Same live-fetch approach.
      const Purchases = getPurchases();
      if (Purchases && rcInitialized) {
        try {
          const fresh = await Purchases.getCustomerInfo();
          if (fresh.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined) {
            queryClient.setQueryData(["revenuecat", "customer-info"], fresh);
            void queryClient.cancelQueries({ queryKey: ["revenuecat", "customer-info"] });
            return fresh;
          }
        } catch {
          // ignore
        }
      }
      throw err;
    }
  };

  const restore = async (): Promise<CustomerInfo | null> => {
    const info = await restoreMutation.mutateAsync();
    if (info) await customerInfoQuery.refetch();
    return info;
  };

  // isLoading is true while RC hasn't settled yet. This covers two windows:
  //
  // 1. RC not yet attempted — safeGetCustomerInfo() returns null immediately
  //    (because !rcInitialized), so customerInfoQuery.isLoading clears almost
  //    instantly. We must keep isLoading=true until initializeRevenueCat() has
  //    run so the routing effect never sees (isSubscribed=false, isLoading=false)
  //    and mistakenly redirects a subscribed user to the paywall.
  //
  // 2. RC successfully configured but data is still null AND no terminal error —
  //    covers the window between initializeRevenueCat() setting rcInitialized=true
  //    (a synchronous module-level write, invisible to React) and the refetch
  //    triggered by invalidateQueries() resolving with real CustomerInfo.
  //
  //    The previous formula gated this on isFetching=true, but a React render
  //    can fire between rcInitialized=true being written and isFetching becoming
  //    true (React Query processes the invalidation asynchronously). In that
  //    render the old formula evaluated pendingRcFetch=false, clearing isLoading
  //    while data was still null — causing a paywall flash for subscribed users
  //    on cold launch.
  //
  //    getCustomerInfo() always returns a non-null CustomerInfo object (from RC's
  //    disk cache or network) for both subscribed and unsubscribed users when RC
  //    is working correctly. data==null therefore reliably means "no real answer
  //    yet" — UNLESS the query has reached a terminal error state (isError=true),
  //    in which case all retries are exhausted and we must exit the loading gate
  //    so the routing effect can fail closed and redirect to the paywall.
  //
  // Fail-closed cases — pendingRcFetch resolves to false, routing fires:
  //   • rcAttempted=true, rcInitialized=false (configure failed / missing key):
  //     neither condition applies; next null-resolve clears isLoading → paywall.
  //   • rcInitialized=true, getCustomerInfo() failed after retries (isError=true):
  //     condition 2 is false; isLoading clears → paywall.
  const pendingRcFetch =
    !rcAttempted ||
    (rcInitialized && customerInfoQuery.data == null && !customerInfoQuery.isError);

  return {
    customerInfo: customerInfoQuery.data ?? null,
    offerings: offeringsQuery.data ?? null,
    isSubscribed,
    introEligible,
    isLoading: customerInfoQuery.isLoading || offeringsQuery.isLoading || pendingRcFetch,
    purchasePackage,
    restore,
    isPurchasing: purchaseMutation.isPending,
    isRestoring: restoreMutation.isPending,
  };
}

type SubscriptionContextValue = ReturnType<typeof useSubscriptionContext>;

/**
 * Web-safe stub returned by useSubscription() when running on web.
 * All purchase/restore operations throw a clear "not available on web" error.
 */
const WEB_STUB: SubscriptionContextValue = {
  customerInfo: null,
  offerings: null,
  isSubscribed: false,
  introEligible: null,
  isLoading: false,
  purchasePackage: async (): Promise<CustomerInfo | null> => {
    throw new Error("In-app purchases are not available on web");
  },
  restore: async (): Promise<CustomerInfo | null> => {
    throw new Error("Restore purchases is not available on web");
  },
  isPurchasing: false,
  isRestoring: false,
};

const Context = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  if (Platform.OS === "web") {
    return <Context.Provider value={WEB_STUB}>{children}</Context.Provider>;
  }
  return <NativeSubscriptionProvider>{children}</NativeSubscriptionProvider>;
}

function NativeSubscriptionProvider({ children }: { children: React.ReactNode }) {
  const value = useSubscriptionContext();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSubscription() {
  const ctx = useContext(Context);
  if (!ctx) {
    // Always return the safe stub rather than throwing — a throw here in
    // production would propagate through the RN bridge as a fatal exception
    // and crash the app with no visible stack trace. Returning the stub keeps
    // the app alive and surfaces a warning in dev.
    if (__DEV__) {
      console.warn(
        "[RevenueCat] useSubscription called outside SubscriptionProvider — returning stub. " +
        "This usually means the root layout crashed before SubscriptionProvider mounted."
      );
    }
    return WEB_STUB;
  }
  return ctx;
}
