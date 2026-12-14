import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { useAuth } from "@/context/AuthContext";
import { guestSession, isSupabaseConfigured } from "@/lib/supabase";

/** Prepare speech in the background. A change to the recital stage gives a
 * previously offline lesson one more opportunity to connect. */
export function useLessonGuest(reciting: boolean) {
  const { user, isLoading, isGuest } = useAuth();
  useFocusEffect(useCallback(() => {
    if (isLoading || user || isGuest || !isSupabaseConfigured) return;
    void guestSession.ensure();
  }, [isLoading, user, isGuest, reciting]));
}
