/**
 * Plays a celebration's haptics, and its sound once a file exists (D-040).
 * Never throws and never blocks: a cue that can't play is simply skipped.
 */
import { getAlarmSession } from "@/features/shell/alarmSession";
import { HAPTIC_PROFILES, type HapticProfile, type SoundCue } from "@/lib/celebration/celebration";
import { Haptics } from "@/lib/haptics";

/** Sound files by cue. Empty until the masters arrive; a missing cue is silent. */
const SOUND_FILES: Partial<Record<SoundCue, number>> = {};

const STRENGTH = {
  light: Haptics.ImpactFeedbackStyle.Light,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
} as const;

/** Schedules the cues against the moment of impact. Returns a cancel function. */
export function playCues({ haptic, sound, impactMs }: { haptic: HapticProfile; sound: SoundCue | null; impactMs: number }): () => void {
  const timers = HAPTIC_PROFILES[haptic].map(({ at, strength }) =>
    setTimeout(() => {
      // An alarm that started meanwhile owns the phone.
      if (getAlarmSession().flow !== "none") return;
      void Haptics.impactAsync(STRENGTH[strength]).catch(() => {});
    }, at * impactMs),
  );
  const file = sound ? SOUND_FILES[sound] : undefined;
  if (__DEV__ && sound && file === undefined) console.debug(`[celebration] ${sound} has no sound file yet`);
  return () => timers.forEach(clearTimeout);
}
