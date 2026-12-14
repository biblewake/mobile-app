import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { useAuth } from "@/context/AuthContext";
import { guestSession, isSupabaseConfigured } from "@/lib/supabase";

/** Start only when a focused lesson reaches voice practice, including onboarding. */
export function useLessonGuest(reciting: boolean) {
  const { user, isLoading, isGuest } = useAuth();
  useFocusEffect(useCallback(() => {
    if (!reciting || isLoading || user || isGuest || !isSupabaseConfigured) return;
    void guestSession.ensure();
  }, [isLoading, user, isGuest, reciting]));
}
