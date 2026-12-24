import { HOME_FUNCTIONS, type WeeklyGoal, type WeeklyVerseGoal } from "@/lib/contracts/reward-settlement";
import { readWeeklyGoal } from "@/lib/home/weeklyGoal";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

/**
 * Saves the weekly verse goal on the server and returns the confirmed state. Null when it wasn't
 * saved: signed out, offline, or a server without migration 028. Never throws; safe to repeat.
 */
export async function saveWeeklyVerseGoal(goal: WeeklyVerseGoal): Promise<WeeklyGoal | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return null;
    const { data: response, error } = await supabase.rpc(HOME_FUNCTIONS.setWeeklyVerseGoal, { request: { goal } });
    if (error || response?.status !== "saved") return null;
    return readWeeklyGoal(response.weeklyGoal);
  } catch {
    return null;
  }
}
