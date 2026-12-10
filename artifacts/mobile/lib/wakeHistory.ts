/**
 * Verse background helper.
 *
 * The legacy writers that lived here (recordWakeEvent, updateStreak: wake_history,
 * verse_stats and streaks) are gone. Settlement is the only writer of streaks
 * and stats (streak contract rule 1, QA-03).
 */

import { supabase } from "@/lib/supabase";

/**
 * Fetch a random active verse_background_image_id from Supabase.
 * Returns null if no rows exist or request fails.
 */
export async function pickRandomVerseBackground(): Promise<string | null> {
  try {
    const { data } = await supabase
      .from("verse_background_images")
      .select("id")
      .eq("is_active", true);

    if (!data || data.length === 0) return null;
    const idx = Math.floor(Math.random() * data.length);
    return data[idx].id as string;
  } catch {
    return null;
  }
}
