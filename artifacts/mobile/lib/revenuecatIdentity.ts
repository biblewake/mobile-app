export const REVENUECAT_ANONYMOUS_IDENTITY = "anonymous";

export interface RevenueCatIdentityClient<CustomerInfo> {
  logIn(appUserID: string): Promise<{ customerInfo: CustomerInfo }>;
  logOut(): Promise<CustomerInfo>;
  getCustomerInfo(): Promise<CustomerInfo>;
  getAppUserID(): Promise<string>;
  isAnonymous(): Promise<boolean>;
}

export function createSerializedRevenueCatQueue() {
  let tail: Promise<void> = Promise.resolve();

  return function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail
      .catch(() => {
        // A rejected operation must not prevent later account changes.
      })
      .then(operation);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}

export async function synchronizeRevenueCatIdentity<CustomerInfo>(
  client: RevenueCatIdentityClient<CustomerInfo>,
  desiredUserId: string | null,
): Promise<{ identityKey: string; customerInfo: CustomerInfo }> {
  let customerInfo: CustomerInfo;

  if (desiredUserId) {
    const result = await client.logIn(desiredUserId);
    customerInfo = result.customerInfo;
  } else if (await client.isAnonymous()) {
    customerInfo = await client.getCustomerInfo();
  } else {
    customerInfo = await client.logOut();
  }

  const nativeIdentityMatches = desiredUserId
    ? (await client.getAppUserID()) === desiredUserId
    : await client.isAnonymous();

  if (!nativeIdentityMatches) {
    throw new Error("RevenueCat app user did not match the requested identity");
  }

  return {
    identityKey: desiredUserId ?? REVENUECAT_ANONYMOUS_IDENTITY,
    customerInfo,
  };
}

export function requireVerifiedRevenueCatIdentity({
  identityStatus,
  activeIdentityKey,
  desiredUserId,
}: {
  identityStatus: "syncing" | "ready" | "failed";
  activeIdentityKey: string | null;
  desiredUserId: string | null;
}): string {
  const desiredIdentityKey = desiredUserId ?? REVENUECAT_ANONYMOUS_IDENTITY;

  if (identityStatus !== "ready" || activeIdentityKey !== desiredIdentityKey) {
    throw new Error(
      "RevenueCat identity is not verified for the current account",
    );
  }

  return desiredIdentityKey;
}
