import AsyncStorage from "@react-native-async-storage/async-storage";

import { HOME_FUNCTIONS, type WeeklyGoal, type WeeklyVerseGoal } from "@/lib/contracts/reward-settlement";
import { goalToRestore, readWeeklyGoal } from "@/lib/home/weeklyGoal";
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

const KEPT = "@bible_wake/weekly_goal_kept_v1";

/**
 * Onboarding's goal. It is written to the device first, so an offline finish or a closed app doesn't
 * lose it, and removed once the server confirms it (then the answer is true). `userId` ties it to the account that chose it.
 */
export async function keepWeeklyGoal(goal: WeeklyVerseGoal, userId: string | null): Promise<boolean> {
  await AsyncStorage.setItem(KEPT, JSON.stringify({ goal, userId })).catch(() => {});
  if (!userId || !(await saveWeeklyVerseGoal(goal))) return false;
  await AsyncStorage.removeItem(KEPT).catch(() => {});
  return true;
}

/**
 * Called when Home has loaded: saves a kept goal unless this account already has one. Returns true
 * when the server's Home state changed and is worth reading again.
 */
export async function restoreWeeklyGoal(userId: string, server: unknown): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(KEPT);
    if (!raw) return false;
    const plan = goalToRestore(JSON.parse(raw), userId, readWeeklyGoal(server));
    if (plan === "wait") return false;
    const saved = plan === "drop" || (await saveWeeklyVerseGoal(plan)) !== null;
    if (saved) await AsyncStorage.removeItem(KEPT);
    return saved && plan !== "drop";
  } catch {
    return false;
  }
}
