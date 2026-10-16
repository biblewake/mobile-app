import type { CustomerInfo, PurchasesOffering, PurchasesOfferings } from "react-native-purchases";
import type { PAYWALL_RESULT } from "react-native-purchases-ui";

export const HARD_PAYWALL_OFFERING_ID = "default";

/** Never silently substitute a different offering or a hardcoded plan list. */
export function selectHardPaywallOffering(
  offerings: PurchasesOfferings | null,
): PurchasesOffering | null {
  const offering = offerings?.all[HARD_PAYWALL_OFFERING_ID];
  return offering?.availablePackages.length ? offering : null;
}

export interface RemotePaywallClient {
  addCustomerInfoUpdateListener(listener: (info: CustomerInfo) => void): void;
  removeCustomerInfoUpdateListener(listener: (info: CustomerInfo) => void): unknown;
  getCustomerInfo(): Promise<CustomerInfo>;
}

/** Prepare RevenueCat only for an explicit user-initiated paywall request. */
export async function runOnDemandRemotePaywall({
  initialize,
  prepareIdentity,
  getOffering,
  client,
  present,
  verifyIdentity,
  saveCustomerInfo,
  entitlement,
}: {
  initialize: () => Promise<boolean>;
  prepareIdentity: () => Promise<void>;
  getOffering: () => Promise<PurchasesOffering | null>;
  client: RemotePaywallClient;
  present: (offering: PurchasesOffering) => Promise<PAYWALL_RESULT>;
  verifyIdentity: () => Promise<unknown>;
  saveCustomerInfo: (info: CustomerInfo) => Promise<void>;
  entitlement: string;
}): Promise<PAYWALL_RESULT> {
  if (!(await initialize())) {
    throw new Error("RevenueCat couldn't initialize. Check your connection and try again.");
  }
  await prepareIdentity();
  const offering = await getOffering();
  if (!offering) {
    throw new Error("The default RevenueCat offering is unavailable or has no plans.");
  }
  return runRemotePaywallTransaction({
    client,
    present: () => present(offering),
    verifyIdentity,
    saveCustomerInfo,
    entitlement,
  });
}

/**
 * Keep the whole native presentation within the caller's billing queue. Native
 * CustomerInfo events preserve the authoritative purchase/restore response;
 * don't overwrite them with an immediate receipt refetch.
 */
export async function runRemotePaywallTransaction({
  client, present, verifyIdentity, saveCustomerInfo, entitlement,
}: {
  client: RemotePaywallClient;
  present: () => Promise<PAYWALL_RESULT>;
  verifyIdentity: () => Promise<unknown>;
  saveCustomerInfo: (info: CustomerInfo) => Promise<void>;
  entitlement: string;
}): Promise<PAYWALL_RESULT> {
  await verifyIdentity();
  let updatedInfo: CustomerInfo | null = null;
  const listener = (info: CustomerInfo) => { updatedInfo = info; };
  client.addCustomerInfoUpdateListener(listener);
  try {
    const result = await present();
    await verifyIdentity();
    if (result === "PURCHASED" || result === "RESTORED") {
      const info = updatedInfo ?? await client.getCustomerInfo();
      await verifyIdentity();
      await saveCustomerInfo(info);
      await verifyIdentity();
      if (!info.entitlements.active[entitlement]) {
        throw new Error(result === "RESTORED"
          ? "No active Bible Wake subscription was found to restore."
          : "Your purchase hasn't activated premium access yet. Please try Restore Purchases.");
      }
    }
    return result;
  } finally {
    client.removeCustomerInfoUpdateListener(listener);
  }
}
