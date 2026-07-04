import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";

const REVIEW_PROMPTED_KEY = "@bible_wake_review_prompted";
const FIRST_ALARM_DISMISSED_KEY = "@bible_wake_first_alarm_dismissed";
const STREAK_MILESTONE_PROMPTED_KEY = "@bible_wake_review_prompted_streak_milestone";

/**
 * Streak length (in days) at which we re-prompt for a review if the user
 * hasn't already left one via the onboarding/first-alarm prompt. A 7-day
 * streak is a genuinely positive moment — the user has built a habit — so
 * it's a good second chance to ask, distinct from the very first prompt.
 */
const STREAK_MILESTONE_DAYS = 7;

async function requestReviewIfAvailable(): Promise<void> {
  const available = await StoreReview.isAvailableAsync();
  if (available) {
    await StoreReview.requestReview();
  }
}

export function useRatingRequest() {
  const promptOnOnboardingComplete = async (): Promise<void> => {
    try {
      const already = await AsyncStorage.getItem(REVIEW_PROMPTED_KEY);
      if (already) return;

      await requestReviewIfAvailable();
      await AsyncStorage.setItem(REVIEW_PROMPTED_KEY, "1");
    } catch {
      // never let rating errors surface to the user
    }
  };

  const promptOnFirstAlarmDismissal = async (): Promise<void> => {
    try {
      const already = await AsyncStorage.getItem(REVIEW_PROMPTED_KEY);
      if (already) return;

      const firstDismissed = await AsyncStorage.getItem(
        FIRST_ALARM_DISMISSED_KEY
      );
      if (firstDismissed) return;

      await AsyncStorage.setItem(FIRST_ALARM_DISMISSED_KEY, "1");
      await requestReviewIfAvailable();
      await AsyncStorage.setItem(REVIEW_PROMPTED_KEY, "1");
    } catch {
      // never let rating errors surface to the user
    }
  };

  /**
   * Second-chance prompt: fires once, the first time the user hits a 7-day
   * streak. Independent of REVIEW_PROMPTED_KEY (the onboarding/first-alarm
   * prompt) — neither Apple nor Google tells us whether that first prompt
   * actually resulted in a review, so we always get one more shot at a
   * genuinely positive moment, gated on its own one-time flag.
   */
  const promptOnStreakMilestone = async (currentStreak: number): Promise<void> => {
    try {
      if (currentStreak !== STREAK_MILESTONE_DAYS) return;

      const already = await AsyncStorage.getItem(STREAK_MILESTONE_PROMPTED_KEY);
      if (already) return;

      await AsyncStorage.setItem(STREAK_MILESTONE_PROMPTED_KEY, "1");
      await requestReviewIfAvailable();
    } catch {
      // never let rating errors surface to the user
    }
  };

  return {
    promptOnOnboardingComplete,
    promptOnFirstAlarmDismissal,
    promptOnStreakMilestone,
  };
}
