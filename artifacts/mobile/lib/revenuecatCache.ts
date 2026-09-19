export const REVENUECAT_CUSTOMER_INFO_QUERY_KEY = [
  "revenuecat",
  "customer-info",
] as const;

interface CustomerInfoCacheClient {
  cancelQueries: (filters: {
    queryKey: readonly string[];
  }) => Promise<unknown>;
  setQueryData: (queryKey: readonly string[], value: unknown) => unknown;
}

/**
 * Cancel first so TanStack Query finishes any state reversion before the
 * authoritative purchase/restore result is written into the cache.
 */
export async function seedRevenueCatCustomerInfoCache(
  queryClient: CustomerInfoCacheClient,
  customerInfo: unknown,
): Promise<void> {
  await queryClient.cancelQueries({
    queryKey: REVENUECAT_CUSTOMER_INFO_QUERY_KEY,
  });
  queryClient.setQueryData(
    REVENUECAT_CUSTOMER_INFO_QUERY_KEY,
    customerInfo,
  );
}