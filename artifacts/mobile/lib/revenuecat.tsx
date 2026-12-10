import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";
import type PurchasesType from "react-native-purchases";
import type {
  CustomerInfo,
  PurchasesOffering,
  PurchasesPackage,
} from "react-native-purchases";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import {
  hasVerifiedPaywallForIdentity,
  isBillingAccessLoading,
  shouldCheckSubscription,
  type RevenueCatIdentityStatus,
  type RevenueCatInitializationStatus,
} from "@/lib/accessGate";
import {
  REVENUECAT_CUSTOMER_INFO_QUERY_KEY,
  revenueCatCustomerInfoQueryKey,
  seedRevenueCatCustomerInfoCache,
} from "@/lib/revenuecatCache";
import {
  createSerializedRevenueCatQueue,
  requireVerifiedRevenueCatIdentity,
  synchronizeRevenueCatIdentity,
} from "@/lib/revenuecatIdentity";
import { useAuth } from "@/context/AuthContext";
import { getAlarmSession } from "@/features/shell/alarmSession";
import { isBillingActive } from "@/lib/access";
import {
  runOnDemandRemotePaywall,
  selectHardPaywallOffering,
} from "@/lib/remotePaywall";
import type { PAYWALL_RESULT } from "react-native-purchases-ui";

const REVENUECAT_TEST_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
const REVENUECAT_IOS_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const REVENUECAT_ANDROID_API_KEY =
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;

export const REVENUECAT_ENTITLEMENT_IDENTIFIER = "premium";

let rcInitializationStatus: RevenueCatInitializationStatus = "idle";
let rcInitializationPromise: Promise<RevenueCatInitializationStatus> | null =
  null;
const enqueueRevenueCatOperation = createSerializedRevenueCatQueue();

/**
 * Lazily load the native `react-native-purchases` module.
 * Returns null on web so the module is never imported there
 * (importing it on web crashes immediately).
 */
function getPurchases(): typeof PurchasesType | null {
  if (Platform.OS === "web") return null;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return (
    require("react-native-purchases") as { default: typeof PurchasesType }
  ).default;
}

function getRevenueCatApiKey(): string | null {
  // Expo Go (storeClient) and web can only use a test key.
  if (
    Platform.OS === "web" ||
    Constants.executionEnvironment === "storeClient"
  ) {
    return REVENUECAT_TEST_API_KEY ?? null;
  }

  // For both dev and production native builds, use the platform-specific key.
  // EAS secrets (EXPO_PUBLIC_REVENUECAT_IOS/ANDROID_API_KEY) are baked into
  // every EAS build (dev client, preview, production) — they are always present
  // in native builds. Apple/Google's sandbox environment is used automatically
  // in development builds, so there is no risk of polluting production data.
  // A separate REVENUECAT_TEST_API_KEY is only needed for Expo Go, which can't
  // use the production keys.
  if (Platform.OS === "ios")
    return REVENUECAT_IOS_API_KEY ?? REVENUECAT_TEST_API_KEY ?? null;
  if (Platform.OS === "android")
    return REVENUECAT_ANDROID_API_KEY ?? REVENUECAT_TEST_API_KEY ?? null;

  return REVENUECAT_TEST_API_KEY ?? null;
}

export function initializeRevenueCat(): Promise<RevenueCatInitializationStatus> {
  // Web: native module is unavailable — skip entirely.
  // WEB_STUB handles the subscription context on web.
  if (Platform.OS === "web") return Promise.resolve("failed");

  // Guard against double-init: Purchases.configure() on iOS 26 / StoreKit2
  // throws an NSException when called a second time, which then gets
  // marshalled onto the Hermes heap from a background GCD queue and races
  // with a JS Set iteration — causing EXC_BAD_ACCESS (SIGSEGV).
  // A shared promise makes every caller await the same initialization attempt.
  if (rcInitializationPromise) return rcInitializationPromise;

  rcInitializationStatus = "initializing";
  rcInitializationPromise = Promise.resolve().then(() => {
    const apiKey = getRevenueCatApiKey();
    if (!apiKey) {
      if (__DEV__) {
        console.warn(
          "[RevenueCat] No API key found for this platform/environment. " +
            "Subscription features will be unavailable. " +
            "Make sure EXPO_PUBLIC_REVENUECAT_IOS_API_KEY / ANDROID_API_KEY are set as EAS secrets.",
        );
      }
      rcInitializationStatus = "failed";
      return rcInitializationStatus;
    }

    const Purchases = getPurchases();
    if (!Purchases) {
      rcInitializationStatus = "failed";
      return rcInitializationStatus;
    }

    try {
      Purchases.setLogLevel(
        __DEV__ ? Purchases.LOG_LEVEL.DEBUG : Purchases.LOG_LEVEL.ERROR,
      );
      Purchases.configure({ apiKey });
      rcInitializationStatus = "ready";
    } catch (err) {
      rcInitializationStatus = "failed";
      if (__DEV__) console.warn("[RevenueCat] configure() failed:", err);
    }

    return rcInitializationStatus;
  });

  return rcInitializationPromise;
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
  if (rcInitializationStatus !== "ready") {
    throw new Error("RevenueCat is not initialized");
  }
  const Purchases = getPurchases();
  if (!Purchases)
    throw new Error("RevenueCat is not available on this platform");
  // Let errors propagate — TanStack Query handles retries and error state.
  return await Purchases.getCustomerInfo();
}

function useSubscriptionContext() {
  const queryClient = useQueryClient();
  const {
    user, isLoading: authLoading, onboardingComplete,
    freeTrialEndsAt, freeTrialLoading, freeTrialError,
  } = useAuth();
  const desiredUserId = user?.id ?? null;
  const desiredIdentityKey = desiredUserId ?? "anonymous";
  const [verifiedPaywallIdentityKey, setVerifiedPaywallIdentityKey] =
    useState<string | null>(null);
  // Dormant while everything is free (lib/access.ts, D-011): RevenueCat is never
  // initialized or queried until the access switch turns premium on.
  const billingEnabled = isBillingActive() && shouldCheckSubscription({
    onboardingComplete,
    authLoading,
    freeTrialLoading,
    freeTrialError,
    freeTrialEndsAt,
  });
  const verifiedPaywallForCurrentIdentity = hasVerifiedPaywallForIdentity({
    onboardingComplete,
    authLoading,
    freeTrialLoading,
    freeTrialError,
    freeTrialEndsAt,
    verifiedPaywallIdentityKey,
    desiredIdentityKey,
  });
  const enforceAndroidIdentityProtection = Platform.OS === "android";
  const [initializationStatus, setInitializationStatus] =
    useState<RevenueCatInitializationStatus>(rcInitializationStatus);
  const [identityStatus, setIdentityStatus] =
    useState<RevenueCatIdentityStatus>(
      enforceAndroidIdentityProtection ? "syncing" : "ready",
    );
  const [activeIdentityKey, setActiveIdentityKey] = useState<string | null>(
    null,
  );
  const identityRequestRef = useRef(0);
  const [billingRetry, setBillingRetry] = useState(0);

  useEffect(() => {
    setVerifiedPaywallIdentityKey(null);
  }, [desiredUserId]);

  useEffect(() => {
    if (!billingEnabled) return;
    let cancelled = false;

    void initializeRevenueCat().then((status) => {
      if (cancelled) return;
      setInitializationStatus(status);
      if (status === "ready") {
        void queryClient.invalidateQueries({
          queryKey: ["revenuecat"],
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [queryClient, billingEnabled]);

  const desiredUserIdRef = useRef<string | null>(desiredUserId);
  desiredUserIdRef.current = desiredUserId;

  // RevenueCat persists its app-user identity on-device. Explicitly synchronize
  // it with Supabase before reading CustomerInfo so one account can never reuse
  // another account's cached entitlement.
  useEffect(() => {
    if (!enforceAndroidIdentityProtection) return;
    if (!billingEnabled) return;
    if (initializationStatus !== "ready" || authLoading) return;

    const requestId = ++identityRequestRef.current;
    let cancelled = false;
    setIdentityStatus("syncing");
    setActiveIdentityKey(null);

    void queryClient.removeQueries({
      queryKey: ["revenuecat", "customer-info"],
    });
    void queryClient.removeQueries({
      queryKey: ["revenuecat", "intro-eligibility"],
    });

    const synchronizeIdentity = enqueueRevenueCatOperation(async () => {
      const Purchases = getPurchases();
      if (!Purchases) {
        throw new Error("RevenueCat is not available on this platform");
      }

      const { customerInfo, identityKey } = await synchronizeRevenueCatIdentity(
        Purchases,
        desiredUserId,
      );

      if (cancelled || requestId !== identityRequestRef.current) {
        return;
      }

      await seedRevenueCatCustomerInfoCache(
        queryClient,
        customerInfo,
        revenueCatCustomerInfoQueryKey(identityKey),
      );
      if (cancelled || requestId !== identityRequestRef.current) {
        return;
      }
      setActiveIdentityKey(identityKey);
      setIdentityStatus("ready");
    });

    void synchronizeIdentity.catch((error) => {
      if (cancelled || requestId !== identityRequestRef.current) {
        return;
      }
      setActiveIdentityKey(null);
      setIdentityStatus("failed");
      if (__DEV__) {
        console.warn("[RevenueCat] Failed to synchronize app user:", error);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    enforceAndroidIdentityProtection,
    initializationStatus,
    authLoading,
    desiredUserId,
    queryClient,
    billingEnabled,
    billingRetry,
  ]);

  const customerInfoQueryKey = enforceAndroidIdentityProtection
    ? revenueCatCustomerInfoQueryKey(activeIdentityKey ?? "unresolved")
    : REVENUECAT_CUSTOMER_INFO_QUERY_KEY;
  const identityMatchesDesired =
    !enforceAndroidIdentityProtection ||
    (identityStatus === "ready" && activeIdentityKey === desiredIdentityKey);
  const customerInfoQuery = useQuery({
    queryKey: customerInfoQueryKey,
    queryFn: safeGetCustomerInfo,
    staleTime: 60 * 1000,
    enabled: billingEnabled && initializationStatus === "ready" && identityMatchesDesired,
    retry: 3,
    retryDelay: 2000,
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: async () => {
      if (initializationStatus !== "ready") {
        throw new Error("RevenueCat is not yet initialized");
      }
      const Purchases = getPurchases();
      if (!Purchases)
        throw new Error("RevenueCat is not available on this platform");
      return await Purchases.getOfferings();
    },
    staleTime: 300 * 1000,
    retry: 3,
    retryDelay: 2000,
    enabled: billingEnabled && initializationStatus === "ready" && identityMatchesDesired,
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
    queryKey: enforceAndroidIdentityProtection
      ? ["revenuecat", "intro-eligibility", activeIdentityKey, annualProductId]
      : ["revenuecat", "intro-eligibility", annualProductId],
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
        if (status === 2) return true; // INTRO_ELIGIBILITY_STATUS_ELIGIBLE
        if (status === 1) return false; // INTRO_ELIGIBILITY_STATUS_INELIGIBLE
        if (status === 3) return false; // INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS
        return null; // INTRO_ELIGIBILITY_STATUS_UNKNOWN → treat as eligible
      } catch {
        return null; // on error treat as unknown (show trial paywall)
      }
    },
    // Only runs once offerings have loaded — which guarantees RC is initialized.
    enabled: billingEnabled && identityMatchesDesired && !!annualProductId,
    staleTime: 300 * 1000,
  });

  const verifyCurrentBillingIdentity = async (): Promise<string> => {
    if (!enforceAndroidIdentityProtection) return "ios";
    const identityKey = requireVerifiedRevenueCatIdentity({
      identityStatus,
      activeIdentityKey,
      desiredUserId,
    });
    if (desiredUserIdRef.current !== desiredUserId) {
      throw new Error(
        "The active account changed during the billing operation",
      );
    }

    const Purchases = getPurchases();
    if (!Purchases) {
      throw new Error("RevenueCat is not available on this platform");
    }
    const nativeIdentityMatches = desiredUserId
      ? (await Purchases.getAppUserID()) === desiredUserId
      : await Purchases.isAnonymous();
    if (!nativeIdentityMatches) {
      throw new Error(
        "RevenueCat identity is not verified for the current account",
      );
    }
    return identityKey;
  };

  const purchaseMutation = useMutation({
    mutationFn: async (
      packageToPurchase: PurchasesPackage,
    ): Promise<CustomerInfo | null> => {
      if (initializationStatus !== "ready") {
        throw new Error("RevenueCat is not initialized");
      }
      const performPurchase = async () => {
        await verifyCurrentBillingIdentity();
        const Purchases = getPurchases();
        if (!Purchases)
          throw new Error("RevenueCat is not available on this platform");
        try {
          const { customerInfo } =
            await Purchases.purchasePackage(packageToPurchase);
          await verifyCurrentBillingIdentity();
          return customerInfo;
        } catch (err) {
          const rcErr = err as { userCancelled?: boolean };
          if (rcErr?.userCancelled) return null;
          throw err;
        }
      };
      return enforceAndroidIdentityProtection
        ? enqueueRevenueCatOperation(performPurchase)
        : performPurchase();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (): Promise<CustomerInfo | null> => {
      if (initializationStatus !== "ready") {
        throw new Error("RevenueCat is not initialized");
      }
      const performRestore = async () => {
        await verifyCurrentBillingIdentity();
        const Purchases = getPurchases();
        if (!Purchases)
          throw new Error("RevenueCat is not available on this platform");
        try {
          const customerInfo = await Purchases.restorePurchases();
          await verifyCurrentBillingIdentity();
          return customerInfo;
        } catch (err) {
          const rcErr = err as { userCancelled?: boolean };
          if (rcErr?.userCancelled) return null;
          throw err;
        }
      };
      return enforceAndroidIdentityProtection
        ? enqueueRevenueCatOperation(performRestore)
        : performRestore();
    },
  });

  // Refetch subscription status whenever the app comes back to the foreground.
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const refetchCustomerInfo = customerInfoQuery.refetch;
  useEffect(() => {
    const handleAppStateChange = (state: AppStateStatus) => {
      if (
        state === "active" &&
        appStateRef.current !== "active" &&
        billingEnabled &&
        identityMatchesDesired &&
        initializationStatus === "ready"
      ) {
        void refetchCustomerInfo();
      }
      appStateRef.current = state;
    };
    const sub = AppState.addEventListener("change", handleAppStateChange);
    return () => sub.remove();
  }, [billingEnabled, identityMatchesDesired, initializationStatus, refetchCustomerInfo]);

  const isSubscribed =
    (billingEnabled || verifiedPaywallForCurrentIdentity) &&
    identityMatchesDesired &&
    customerInfoQuery.data?.entitlements.active?.[
      REVENUECAT_ENTITLEMENT_IDENTIFIER
    ] !== undefined;

  const introEligible: boolean | null = introEligibilityQuery.data ?? null;

  const purchasePackage = async (
    pkg: PurchasesPackage,
  ): Promise<CustomerInfo | null> => {
    if (enforceAndroidIdentityProtection) {
      requireVerifiedRevenueCatIdentity({
        identityStatus,
        activeIdentityKey,
        desiredUserId,
      });
    }
    try {
      const info = await purchaseMutation.mutateAsync(pkg);
      if (info) {
        await verifyCurrentBillingIdentity();
        // Seed the cache immediately so isSubscribed flips to true before the
        // gatekeeper effect in _layout.tsx fires. Do NOT refetch here — an
        // immediate Purchases.getCustomerInfo() call races with Apple's sandbox
        // receipt-validation delay and can return no entitlement, overwriting
        // the correct purchase data and bouncing the user back to Part A.
        // Cancel any in-flight refetch (e.g. the AppState foreground refetch
        // triggered when the Apple IAP sheet closes) so it cannot race against
        // and overwrite the purchase result before the gatekeeper navigates to
        // /(tabs). Without this, getCustomerInfo() called mid-purchase can
        // resolve with no entitlement and flip isSubscribed back to false.
        await seedRevenueCatCustomerInfoCache(
          queryClient,
          info,
          customerInfoQueryKey,
        );
        await verifyCurrentBillingIdentity();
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
      if (Purchases && initializationStatus === "ready") {
        try {
          const fetchFreshCustomerInfo = async () => {
            await verifyCurrentBillingIdentity();
            const info = await Purchases.getCustomerInfo();
            await verifyCurrentBillingIdentity();
            return info;
          };
          const fresh = enforceAndroidIdentityProtection
            ? await enqueueRevenueCatOperation(fetchFreshCustomerInfo)
            : await fetchFreshCustomerInfo();
          if (
            fresh.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !==
            undefined
          ) {
            // User is subscribed — seed cache so isSubscribed flips immediately.
            await seedRevenueCatCustomerInfoCache(
              queryClient,
              fresh,
              customerInfoQueryKey,
            );
            await verifyCurrentBillingIdentity();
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
      if (Purchases && initializationStatus === "ready") {
        try {
          const fetchFreshCustomerInfo = async () => {
            await verifyCurrentBillingIdentity();
            const info = await Purchases.getCustomerInfo();
            await verifyCurrentBillingIdentity();
            return info;
          };
          const fresh = enforceAndroidIdentityProtection
            ? await enqueueRevenueCatOperation(fetchFreshCustomerInfo)
            : await fetchFreshCustomerInfo();
          if (
            fresh.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !==
            undefined
          ) {
            await seedRevenueCatCustomerInfoCache(
              queryClient,
              fresh,
              customerInfoQueryKey,
            );
            await verifyCurrentBillingIdentity();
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
    if (enforceAndroidIdentityProtection) {
      requireVerifiedRevenueCatIdentity({
        identityStatus,
        activeIdentityKey,
        desiredUserId,
      });
    }
    const info = await restoreMutation.mutateAsync();
    if (info) {
      await verifyCurrentBillingIdentity();
      await seedRevenueCatCustomerInfoCache(
        queryClient,
        info,
        customerInfoQueryKey,
      );
      await verifyCurrentBillingIdentity();
    }
    return info;
  };

  const accessLoading = isBillingAccessLoading({
    enforceAccountScopedAccess: enforceAndroidIdentityProtection,
    initializationStatus,
    identityStatus,
    identityMatchesDesired,
    authLoading,
    hasCustomerInfo: customerInfoQuery.data != null,
    customerInfoIsError: customerInfoQuery.isError,
  });

  const presentRemotePaywall = async (
    present: (offering: PurchasesOffering) => Promise<PAYWALL_RESULT>,
    knownOffering?: PurchasesOffering,
  ) => {
    const operation = async () => {
      if (authLoading || onboardingComplete !== true) {
        throw new Error("Finish signing in and onboarding before opening subscription options.");
      }

      let paywallCustomerInfoKey = enforceAndroidIdentityProtection
        ? revenueCatCustomerInfoQueryKey(desiredIdentityKey)
        : REVENUECAT_CUSTOMER_INFO_QUERY_KEY;
      const verifyIdentity = async (Purchases: typeof PurchasesType) => {
        if (desiredUserIdRef.current !== desiredUserId) {
          throw new Error("The active account changed during the billing operation");
        }
        if (enforceAndroidIdentityProtection) {
          const nativeIdentityMatches = desiredUserId
            ? (await Purchases.getAppUserID()) === desiredUserId
            : await Purchases.isAnonymous();
          if (!nativeIdentityMatches) {
            throw new Error("RevenueCat identity is not verified for the current account.");
          }
        }
        if (desiredUserIdRef.current !== desiredUserId) {
          throw new Error("The active account changed during the billing operation");
        }
      };
      const prepareIdentity = async (Purchases: typeof PurchasesType) => {
        if (desiredUserIdRef.current !== desiredUserId) {
          throw new Error("The active account changed during the billing operation");
        }
        if (!enforceAndroidIdentityProtection) return;

        if (
          billingEnabled &&
          identityStatus === "ready" &&
          activeIdentityKey === desiredIdentityKey
        ) {
          await verifyCurrentBillingIdentity();
          return;
        }

        setIdentityStatus("syncing");
        setActiveIdentityKey(null);
        try {
          const synchronized = await synchronizeRevenueCatIdentity(
            Purchases,
            desiredUserId,
          );
          await verifyIdentity(Purchases);
          paywallCustomerInfoKey = revenueCatCustomerInfoQueryKey(
            synchronized.identityKey,
          );
          await seedRevenueCatCustomerInfoCache(
            queryClient,
            synchronized.customerInfo,
            paywallCustomerInfoKey,
          );
          setActiveIdentityKey(synchronized.identityKey);
          setIdentityStatus("ready");
        } catch (error) {
          setActiveIdentityKey(null);
          setIdentityStatus("failed");
          throw error;
        }
      };
      const getOffering = async (Purchases: typeof PurchasesType) => {
        if (knownOffering) return knownOffering;
        const freshOfferings = await Purchases.getOfferings();
        queryClient.setQueryData(["revenuecat", "offerings"], freshOfferings);
        return selectHardPaywallOffering(freshOfferings);
      };

      const result = await runOnDemandRemotePaywall({
        initialize: async () => {
          const status = await initializeRevenueCat();
          setInitializationStatus(status);
          if (status !== "ready") {
            throw new Error("RevenueCat couldn't initialize. Check your connection and try again.");
          }
          const Purchases = getPurchases();
          if (!Purchases) {
            throw new Error("RevenueCat is not available on this device.");
          }
          return Purchases;
        },
        prepareIdentity,
        getOffering,
        // Never over a ringing alarm (QA-02): checked here, at the moment of presentation, after the
        // identity sync and getOfferings awaits above, not before them. The native paywall can't be
        // dismissed from JS, so a ring that starts during those awaits must stop it from opening.
        present: async (offering) =>
          getAlarmSession().flow !== "none" ? ("NOT_PRESENTED" as PAYWALL_RESULT) : present(offering),
        verifyIdentity,
        saveCustomerInfo: (info) =>
          seedRevenueCatCustomerInfoCache(
            queryClient,
            info,
            paywallCustomerInfoKey,
          ),
        entitlement: REVENUECAT_ENTITLEMENT_IDENTIFIER,
      });
      if (result === "PURCHASED" || result === "RESTORED") {
        // Reflect the verified transaction without enabling background checks
        // or immediately refetching and overwriting its authoritative receipt.
        setVerifiedPaywallIdentityKey(desiredIdentityKey);
      }
      return result;
    };
    // Native UI purchase/restore cannot be cancelled by a React unmount. Hold
    // Android's existing queue until the entire presentation settles so a
    // queued account switch cannot run in the middle of a store transaction.
    return enforceAndroidIdentityProtection
      ? enqueueRevenueCatOperation(operation)
      : operation();
  };

  return {
    customerInfo: customerInfoQuery.data ?? null,
    offerings: offeringsQuery.data ?? null,
    isSubscribed,
    introEligible,
    initializationStatus,
    canPresentPaywall: billingEnabled && initializationStatus === "ready" &&
      identityMatchesDesired && !authLoading,
    billingIdentityKey: desiredIdentityKey,
    presentRemotePaywall,
    isLoading: billingEnabled && accessLoading,
    billingError: billingEnabled && (
      initializationStatus === "failed" ||
      identityStatus === "failed" ||
      customerInfoQuery.isError ||
      offeringsQuery.isError
    ),
    retryBilling: async () => {
      setBillingRetry((attempt) => attempt + 1);
      await queryClient.invalidateQueries({ queryKey: ["revenuecat"] });
    },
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
  initializationStatus: "failed",
  canPresentPaywall: false,
  billingIdentityKey: "unavailable",
  presentRemotePaywall: async () => {
    throw new Error("Billing is unavailable in this preview");
  },
  isLoading: false,
  billingError: true,
  retryBilling: async () => {},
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

export function SubscriptionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  if (Platform.OS === "web") {
    return <Context.Provider value={WEB_STUB}>{children}</Context.Provider>;
  }
  return <NativeSubscriptionProvider>{children}</NativeSubscriptionProvider>;
}

function NativeSubscriptionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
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
          "This usually means the root layout crashed before SubscriptionProvider mounted.",
      );
    }
    return WEB_STUB;
  }
  return ctx;
}
