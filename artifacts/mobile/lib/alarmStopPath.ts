// Pure decisions for the alarm stop path, extracted from
// app/alarm-ringing.tsx so the "a ringing alarm can always be stopped" rule
// can be tested without a device. See alarmStopPath.test.mjs.

export type RingingPhase = "ringing" | "checks" | "recital";

export interface SlideToStopInput {
  /**
   * Whether the alarm record for the requested id has been found in the
   * alarms context. False on an offline cold start, when the Supabase fetch
   * fails and the context stays empty.
   */
  alarmLoaded: boolean;
  /** Number of wake-up checks (math, typing, photo) configured on the alarm. */
  checksCount: number;
}

export interface SlideToStopPlan {
  /** False means the slide is ignored: no unlock prompt, no state change. */
  proceed: boolean;
  /** Stop the ringing (native Android service and JS player) right away. */
  stopRingingNow: boolean;
  /** Phase to move to after the slide. */
  nextPhase: RingingPhase;
}

/**
 * What happens when the user completes slide-to-stop. Mirrors the current
 * `beginChallenge` in app/alarm-ringing.tsx. The Android keyguard unlock
 * prompt runs between `proceed` and acting on the rest of the plan.
 */
export function planSlideToStop({
  alarmLoaded,
  checksCount,
}: SlideToStopInput): SlideToStopPlan {
  if (!alarmLoaded) {
    return { proceed: false, stopRingingNow: false, nextPhase: "ringing" };
  }
  if (checksCount > 0) {
    return { proceed: true, stopRingingNow: false, nextPhase: "checks" };
  }
  return { proceed: true, stopRingingNow: true, nextPhase: "recital" };
}
