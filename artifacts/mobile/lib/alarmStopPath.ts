// Pure decisions for the alarm stop path, extracted from
// app/alarm/ringing.tsx so the "a ringing alarm can always be stopped" rule
// can be tested without a device. See alarmStopPath.test.mjs.

export type RingingPhase = "ringing" | "checks" | "recital";
/** Where a completed slide leads: a phase of the ringing screen, or Home. */
export type SlideDestination = RingingPhase | "home";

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
  /**
   * Phase to move to after the slide. "home": there is nothing to run after
   * stopping (no alarm record), so the alarm is dismissed and the app goes Home.
   */
  nextPhase: SlideDestination;
}

/**
 * What happens when the user completes slide-to-stop. Mirrors
 * `beginChallenge` in app/alarm/ringing.tsx.
 *
 * Stopping never needs the alarm record (native alarm contract §4.1, BW-G2-02):
 * after an offline cold start the JS alarm list can be empty, and the slide
 * still silences the native alarm and goes Home. When `stopRingingNow` is set,
 * the ringing stops before the Android unlock prompt (§4.6); the unlock only
 * guards what comes next.
 */
export function planSlideToStop({
  alarmLoaded,
  checksCount,
}: SlideToStopInput): SlideToStopPlan {
  if (!alarmLoaded) {
    return { proceed: true, stopRingingNow: true, nextPhase: "home" };
  }
  if (checksCount > 0) {
    return { proceed: true, stopRingingNow: false, nextPhase: "checks" };
  }
  return { proceed: true, stopRingingNow: true, nextPhase: "recital" };
}
