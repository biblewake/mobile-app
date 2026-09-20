import { useEffect } from "react";
import { AppState } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { readFeatureFlag } from "@/lib/featureFlags";

/**
 * Fetches a boolean feature flag and refreshes it whenever the screen mounts or
 * the app returns to the foreground. Errors fail closed.
 */
export function useFeatureFlag(key: string): boolean {
  const query = useQuery({
    queryKey: ["feature-flag", key],
    enabled: isSupabaseConfigured,
    queryFn: () =>
      readFeatureFlag(async (flagKey) => {
        const result = await supabase
          .from("feature_flags")
          .select("value")
          .eq("key", flagKey)
          .single();
        return {
          data: result.data,
          error: result.error,
        };
      }, key),
    staleTime: 0,
    gcTime: 5 * 60 * 1000,
    refetchOnMount: "always",
    retry: false,
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void query.refetch();
      }
    });
    return () => subscription.remove();
  }, [query.refetch]);

  if (!isSupabaseConfigured || query.isError) return false;
  return query.data ?? false;
}
